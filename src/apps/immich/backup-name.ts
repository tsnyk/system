/** Names Immich gives its database backups. Nothing else gets into a path. */
export const isBackupName = (name: unknown): name is string =>
  typeof name === 'string' && /^\w[\w.+-]{0,200}\.sql(\.gz)?$/.test(name) && !name.includes('..')
