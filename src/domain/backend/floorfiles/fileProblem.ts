// The one error a file the player chose cannot be used raises: its message is said as it is.

/** A file that cannot be used, with the words the player reads. */
export class FileProblem extends Error {
  /** Keeps the message the file problem is shown with. */
  constructor(message: string) {
    super(message);
    this.name = "FileProblem";
  }
}
