/** Input that is refused. The message is for the user; `field` as in StatusActionResult. */
export class StatusInputError extends Error {
  constructor(
    message: string,
    public readonly field?: string,
  ) {
    super(message)
    this.name = 'StatusInputError'
  }
}
