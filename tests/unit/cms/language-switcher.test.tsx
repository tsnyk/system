// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { savePostTranslationAction, translatePostAction } from '@/apps/cms/admin/actions/ai'
import { saveDocumentAction } from '@/apps/cms/admin/actions/documents'
import type { TranslationSummary } from '@/apps/cms/admin/services/ai/translations'
import {
  DocumentForm,
  type DocumentFormProps,
} from '@/apps/cms/components/admin/document-editor/document-form'
import { languageName, postLocales } from '@/apps/cms/lib/locales'

vi.setConfig({ testTimeout: 30_000 })
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('@/apps/cms/admin/actions/ai', () => ({
  savePostTranslationAction: vi.fn(),
  translatePostAction: vi.fn(),
  deletePostTranslationAction: vi.fn(),
}))
vi.mock('@/apps/cms/admin/actions/documents', () => ({
  saveDocumentAction: vi.fn(),
  cancelScheduleAction: vi.fn(),
  deleteDocumentsAction: vi.fn(),
  setArchivedAction: vi.fn(),
  unpublishDocumentAction: vi.fn(),
}))
vi.mock('@/apps/cms/components/editor/rich-text-editor', () => ({
  RichTextEditor: () => <div>editor</div>,
}))
vi.mock('@/apps/cms/components/admin/document-editor/schedule-dialog', () => ({
  ScheduleDialog: () => null,
}))
vi.mock('@/apps/cms/components/admin/document-editor/versions-sheet', () => ({
  VersionsSheet: () => null,
}))
vi.mock('@/apps/cms/components/admin/image-field', () => ({ ImageField: () => null }))
vi.mock('@/apps/cms/components/admin/option-multi-select', () => ({
  OptionMultiSelect: () => null,
}))

const NOW = '2027-01-01T00:00:00.000Z'
const DOC = {
  id: 7,
  values: {
    title: 'Hello',
    slug: 'hello',
    excerpt: '',
    content: null,
    featuredImage: null,
    author: null,
    categories: [],
    tags: [],
    featured: false,
    publishedAt: null,
    seo: { title: '', description: '', image: null, canonicalUrl: '' },
  },
  status: { state: 'draft', hasUnpublishedChanges: false, goesLiveAt: null },
  media: [],
  schedules: [],
  updatedAt: NOW,
  publishedSlug: null,
  readingTime: null,
} as unknown as DocumentFormProps['doc']

const thai = (title: string): TranslationSummary => ({
  id: 1,
  locale: 'th',
  title,
  excerpt: '',
  metaTitle: '',
  metaDescription: '',
  content: null,
  source: 'manual',
  model: null,
  updatedAt: NOW,
  sourceUpdatedAt: null,
})

const show = (doc: DocumentFormProps['doc'], items: TranslationSummary[] = []) =>
  render(
    <DocumentForm
      collection="posts"
      doc={doc}
      translations={{ items, locales: [], sourceLocale: 'en' }}
    />,
  )
const lang = (name: string | RegExp) => screen.getByRole('button', { name })

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('postLocales', () => {
  it('always has English and Thai, with the source language first', () => {
    expect(postLocales('en')).toEqual(['en', 'th'])
    expect(postLocales('th', ['ja', 'en'])).toEqual(['th', 'en', 'ja'])
    expect(languageName('th')).toBe('Thai')
  })
})

describe('language switcher', () => {
  it('saves Thai on its own and keeps unsaved text while switching', async () => {
    const user = userEvent.setup()
    vi.mocked(savePostTranslationAction).mockResolvedValue({ ok: true, data: thai('สวัสดี') })
    show(DOC)
    await user.click(lang('Thai'))
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull()
    await user.type(screen.getByLabelText('Thai title'), 'สวัสดี')

    await user.click(lang('English'))
    expect(lang('Thai (unsaved changes)')).toBeTruthy()
    await user.click(lang(/^Thai/))
    expect((screen.getByLabelText('Thai title') as HTMLInputElement).value).toBe('สวัสดี')

    await user.click(screen.getByRole('button', { name: /^Save Thai/ }))
    expect(savePostTranslationAction).toHaveBeenCalledWith(
      7,
      'th',
      expect.objectContaining({ title: 'สวัสดี' }),
    )
    expect(saveDocumentAction).not.toHaveBeenCalled()
    await waitFor(() => expect(lang('Thai')).toBeTruthy())
  })

  it('asks before AI replaces Thai text, then shows the new text', async () => {
    const user = userEvent.setup()
    vi.mocked(translatePostAction).mockResolvedValue({ ok: true, data: thai('ใหม่') })
    show(DOC, [thai('เก่า')])
    await user.click(lang('Thai'))
    await user.click(screen.getByRole('button', { name: 'Translate from English' }))
    expect(translatePostAction).not.toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: 'Replace' }))
    await waitFor(() =>
      expect((screen.getByLabelText('Thai title') as HTMLInputElement).value).toBe('ใหม่'),
    )
  })

  it('opens other languages only after a new post is saved', () => {
    show(null)
    expect(lang('Thai').hasAttribute('disabled')).toBe(true)
    expect(screen.getByText('Save the draft to add other languages.')).toBeTruthy()
  })
})
