import type { Account, ImportPreview, ImportTarget } from '../types'
import type { BatchFile, StatementBatch } from './batch'
import {
  accountKey,
  existingAccount,
  isStatementFile,
  judge,
  MAX_FILES,
  newAccountFor,
  newRows,
  refusal,
  sameFile,
} from './batch-rules'
import type { ImportAnswer, ImportDone } from './request'

export interface StatementServer {
  preview: (
    file: File,
    password: string,
    signal: AbortSignal,
    accountId?: number,
  ) => Promise<ImportAnswer<ImportPreview>>
  save: (
    file: File,
    password: string,
    target: ImportTarget,
    signal: AbortSignal,
  ) => Promise<ImportAnswer<ImportDone & { accountId?: number }>>
}

export interface BatchOptions {
  accounts: Account[]
  /** called once after `save`, if anything was saved */
  onSaved: () => void
}

type Snapshot = Pick<StatementBatch, 'files' | 'samePassword' | 'busy' | 'notice'>

/** A file with what the page must not see. */
interface Entry {
  view: BatchFile
  file: File
  /** opened the file */
  password: string | null
  /** typed for this file, not tried yet */
  typed: string | null
  /** did not open it */
  tried: Set<string>
  /** what the user ticked */
  choice: boolean | null
}

const EMPTY: Snapshot = { files: [], samePassword: true, busy: false, notice: null }
const WRONG = 'This password does not open the file.'
const WRONG_SHARED = 'The password of the other files does not open this one.'

/**
 * Reads and saves the chosen statements, one request at a time because the server holds each file
 * in memory. Passwords stay in here: the snapshot never contains one.
 */
export class StatementQueue {
  private entries: Entry[] = []
  /** passwords that opened a file, in that order */
  private working: string[] = []
  /** typed while all files share one; tried on every locked file, even if the first refuses it */
  private shared: string[] = []
  private samePassword = true
  private notice: Snapshot['notice'] = null
  private current: Snapshot = EMPTY

  private readonly listeners = new Set<() => void>()
  private inbox: File[] = []
  private admitting = false
  /** changes with every reset, for work that was waiting meanwhile */
  private round = 0
  private count = 0

  private running = false
  private active: { entry: Entry; controller: AbortController } | null = null
  /** ticked when the user pressed save, not saved yet */
  private toSave: Entry[] = []
  private saving: { done: Promise<void>; finish: () => void; saved: number } | null = null
  /** accounts this batch saved to, by their key */
  private readonly savedTo = new Map<string, number>()

  constructor(
    private readonly server: StatementServer,
    private options: BatchOptions,
  ) {}

  configure = (options: BatchOptions) => {
    this.options = options
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  snapshot = () => this.current

  /* ---------------- What the page can do ---------------- */

  add = (files: Iterable<File>) => {
    this.inbox.push(...files)
    void this.admit()
  }

  remove = (id: string) => {
    const entry = this.find(id)
    // A save cannot be taken back halfway.
    if (!entry || entry.view.state === 'saving') return
    this.abort(entry)
    this.entries = this.entries.filter((other) => other !== entry)
    this.toSave = this.toSave.filter((other) => other !== entry)
    this.forget()
    this.emit()
  }

  setSamePassword = (same: boolean) => {
    this.samePassword = same
    this.wake()
    this.goOn()
  }

  unlock = (id: string, password: string) => {
    const entry = this.find(id)
    if (!entry || !password || entry.view.preview) return
    const { state } = entry.view
    if (state !== 'locked' && state !== 'waiting' && state !== 'reading') return
    if (entry.tried.has(password)) this.patch(entry, { problem: WRONG })
    else {
      entry.typed = password
      if (state === 'locked') this.patch(entry, { state: 'waiting', problem: null })
    }
    if (this.samePassword) this.shared.push(password)
    this.wake()
    this.goOn()
  }

  setTarget = (id: string, target: ImportTarget) => {
    const entry = this.find(id)
    if (!entry?.view.preview) return
    const { state, preview, target: before } = entry.view
    if (state === 'saving' || state === 'saved') return
    const accountId = 'accountId' in target ? target.accountId : null
    const counted = state === 'ready' || state === 'known'
    if (counted && before && 'accountId' in before && before.accountId === accountId) return

    this.abort(entry)
    // The duplicates were those of the other account.
    const next = { ...preview, accountId, duplicates: 0 }
    this.patch(entry, {
      target,
      preview: next,
      ...(accountId === null ? judge(next, entry.choice) : { state: 'waiting', problem: null }),
    })
    this.goOn()
  }

  setSelected = (id: string, selected: boolean) => {
    const entry = this.find(id)
    if (!entry?.view.preview || newRows(entry.view.preview) === 0) return
    if (['failed', 'saving', 'saved'].includes(entry.view.state)) return
    entry.choice = selected
    this.patch(entry, { selected })
    this.emit()
  }

  retry = (id: string) => {
    const entry = this.find(id)
    if (entry?.view.state !== 'failed') return
    this.notice = null
    this.patch(entry, { state: 'waiting', problem: null })
    this.goOn()
  }

  save = (): Promise<void> => {
    const ticked = this.entries.filter(
      (entry) =>
        entry.view.selected &&
        (entry.view.state === 'ready' || entry.view.state === 'known') &&
        !this.toSave.includes(entry),
    )
    if (ticked.length > 0) {
      this.notice = null
      this.toSave.push(...ticked)
      if (!this.saving) {
        let finish = () => {}
        const done = new Promise<void>((resolve) => (finish = resolve))
        this.saving = { done, finish, saved: 0 }
      }
    }
    const done = this.saving?.done ?? Promise.resolve()
    void this.run()
    return done
  }

  reset = () => {
    this.round++
    this.active?.controller.abort()
    this.entries = []
    this.toSave = []
    this.inbox = []
    this.working = []
    this.shared = []
    this.savedTo.clear()
    this.samePassword = true
    this.notice = null
    this.emit()
  }

  /* ---------------- Choosing files ---------------- */

  private async admit() {
    if (this.admitting) return
    this.admitting = true
    const { round } = this
    const refused = { wrongType: [] as string[], twice: [] as string[], tooMany: 0 }
    let file: File | undefined
    while (round === this.round && (file = this.inbox.shift())) {
      if (!isStatementFile(file)) refused.wrongType.push(file.name)
      else if (await this.isChosen(file)) refused.twice.push(file.name)
      else if (round !== this.round) break
      else if (this.entries.filter(({ view }) => view.state !== 'saved').length >= MAX_FILES)
        refused.tooMany++
      else this.entries = [...this.entries, this.entry(file)]
    }
    this.admitting = false
    if (round !== this.round) {
      // Files chosen after the reset.
      if (this.inbox.length > 0) void this.admit()
      return
    }
    this.notice = null
    const message = refusal(refused)
    if (message) this.tell(message)
    this.goOn()
  }

  private async isChosen(file: File): Promise<boolean> {
    for (const other of this.entries) if (await sameFile(file, other.file)) return true
    return false
  }

  private entry(file: File): Entry {
    return {
      file,
      password: null,
      typed: null,
      tried: new Set(),
      choice: null,
      view: {
        id: String(++this.count),
        name: file.name,
        size: file.size,
        state: 'waiting',
        preview: null,
        target: null,
        selected: false,
        problem: null,
        result: null,
      },
    }
  }

  /* ---------------- One request after the other ---------------- */

  private async run() {
    if (this.running) return
    this.running = true
    let job: (() => Promise<boolean>) | null
    while ((job = this.next())) {
      if (await job()) continue
      this.toSave = [] // the session ended
      break
    }
    this.running = false
    this.forget()
    this.emit()
    this.finishSave()
  }

  /** Saving comes first; a file of the same account as one just saved is read again before. */
  private next(): (() => Promise<boolean>) | null {
    while (this.toSave.length > 0) {
      const entry = this.toSave[0]
      const { state, selected } = entry.view
      if (selected && state === 'waiting') return () => this.read(entry)
      this.toSave.shift()
      if (selected && (state === 'ready' || state === 'known')) return () => this.store(entry)
    }
    this.finishSave()
    const waiting = this.entries.find(({ view }) => view.state === 'waiting')
    return waiting ? () => this.read(waiting) : null
  }

  private finishSave() {
    const { saving } = this
    if (!saving || this.toSave.length > 0) return
    this.saving = null
    if (saving.saved > 0) this.options.onSaved()
    saving.finish()
  }

  /** Like `store`, answers whether the queue can go on. */
  private async read(entry: Entry): Promise<boolean> {
    const { signal } = this.begin(entry, 'reading')
    for (;;) {
      const password = this.candidate(entry)
      if (password === null) {
        this.patch(entry, { state: 'locked', preview: null, selected: false })
        this.emit()
        return true
      }
      const { target } = entry.view
      const accountId = target && 'accountId' in target ? target.accountId : undefined
      const answer = await this.server.preview(entry.file, password, signal, accountId)
      if (signal.aborted) return true
      if (!answer.ok) {
        if (answer.code !== 'password') return this.fail(entry, answer)
        this.refuse(entry, password)
        continue
      }

      this.opened(entry, password)
      const { data } = answer
      const next = this.targetFor(entry, data)
      const goesTo = 'accountId' in next ? next.accountId : null
      this.patch(entry, { target: next })
      // The duplicates of that account have not been counted yet.
      if (goesTo !== null && goesTo !== accountId && goesTo !== data.accountId) continue
      const duplicates = goesTo === null ? 0 : data.duplicates
      const preview = { ...data, accountId: goesTo, duplicates }
      this.patch(entry, { preview, ...judge(preview, entry.choice) })
      this.emit()
      return true
    }
  }

  private async store(entry: Entry): Promise<boolean> {
    const target = entry.view.target!
    const { signal } = this.begin(entry, 'saving')
    const answer = await this.server.save(entry.file, entry.password ?? '', target, signal)
    if (signal.aborted) {
      // It may have been saved all the same.
      if (this.saving) this.saving.saved++
      return true
    }
    if (!answer.ok) return this.fail(entry, answer)
    if (this.saving) this.saving.saved++
    this.patch(entry, { state: 'saved', result: answer.data, selected: false })
    entry.password = null
    entry.tried.clear()
    this.checkAgain(target, answer.data.accountId)
    this.forget()
    this.emit()
    return true
  }

  /** Statements of one account may share rows, so what is new in the others has changed. */
  private checkAgain(target: ImportTarget, savedTo?: number) {
    const { accounts } = this.options
    const key = accountKey(target, accounts)
    const accountId = 'accountId' in target ? target.accountId : savedTo
    if (accountId !== undefined) this.savedTo.set(key, accountId)
    for (const entry of this.entries) {
      const { state, preview, target: other } = entry.view
      if (!preview || !other || state === 'saved' || accountKey(other, accounts) !== key) continue
      if (accountId !== undefined) this.patch(entry, { target: { accountId } })
      if ((state === 'ready' || state === 'known') && newRows(preview) > 0)
        this.patch(entry, { state: 'waiting' })
    }
  }

  private targetFor({ view }: Entry, { accountId, statement }: ImportPreview): ImportTarget {
    const suggested = { newAccount: newAccountFor(statement) }
    const target = view.target ?? (accountId === null ? suggested : { accountId })
    if ('accountId' in target) return target
    const { accounts } = this.options
    const key = accountKey(target, accounts)
    const existing = this.savedTo.get(key) ?? existingAccount(target, accounts)
    if (existing !== null) return { accountId: existing }
    // Created since the page got its list of accounts.
    if (accountId !== null && key === accountKey(suggested, accounts)) return { accountId }
    return target
  }

  private begin(entry: Entry, state: 'reading' | 'saving') {
    const controller = new AbortController()
    this.active = { entry, controller }
    this.patch(entry, { state, problem: null })
    this.emit()
    return controller
  }

  private abort(entry: Entry) {
    if (this.active?.entry === entry) this.active.controller.abort()
  }

  private fail(entry: Entry, { error, code }: { error: string; code?: string }): boolean {
    this.patch(entry, { state: 'failed', problem: error })
    const ended = code === 'session'
    if (ended) this.tell(error)
    this.emit()
    return !ended
  }

  /* ---------------- Passwords ---------------- */

  /** The next password to try on a file, or null: never one that it has refused. */
  private candidate({ password, typed, tried }: Entry): string | null {
    if (password !== null) return password
    if (!tried.has('')) return ''
    if (typed !== null) return typed
    if (!this.samePassword) return null
    return [...this.working, ...this.shared].find((other) => !tried.has(other)) ?? null
  }

  private refuse(entry: Entry, password: string) {
    entry.tried.add(password)
    entry.password = null
    if (password === '') return
    if (entry.typed === password || !this.working.includes(password))
      this.patch(entry, { problem: WRONG })
    else if (!entry.view.problem) this.patch(entry, { problem: WRONG_SHARED })
    if (entry.typed === password) entry.typed = null
  }

  private opened(entry: Entry, password: string) {
    entry.password = password
    entry.typed = null
    if (password && !this.working.includes(password)) this.working.push(password)
    this.wake()
  }

  /** Locked files go back into the queue when there is a password they have not seen. */
  private wake() {
    for (const entry of this.entries)
      if (entry.view.state === 'locked' && this.candidate(entry) !== null)
        this.patch(entry, { state: 'waiting' })
  }

  /** Drops the passwords that no file needs any more. */
  private forget() {
    const unread = this.entries.some(
      ({ view }) => view.state === 'waiting' || view.state === 'reading',
    )
    if (!unread) this.shared = []
    this.working = this.working.filter(
      (password) =>
        unread ||
        this.entries.some(
          (entry) =>
            entry.password === password ||
            (entry.view.state === 'locked' && !entry.tried.has(password)),
        ),
    )
  }

  /* ---------------- State ---------------- */

  private find(id: string) {
    return this.entries.find(({ view }) => view.id === id)
  }

  private patch(entry: Entry, change: Partial<BatchFile>) {
    entry.view = { ...entry.view, ...change }
  }

  private tell(message: string) {
    this.notice = { at: Math.max(Date.now(), (this.notice?.at ?? 0) + 1), message }
  }

  /** Shows what changed and works on what is waiting. */
  private goOn() {
    this.emit()
    void this.run()
  }

  private emit() {
    this.current = {
      files: this.entries.map(({ view }) => view),
      samePassword: this.samePassword,
      busy: this.running,
      notice: this.notice,
    }
    for (const listener of this.listeners) listener()
  }
}
