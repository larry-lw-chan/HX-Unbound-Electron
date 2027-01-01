// One-use tickets for stored-place confirmations: an ask holds at most one operation, `go` runs it
// only for the ticket it issued, and a newer ask or a cancel voids every older ticket.

export interface TicketAsk {
  title: string;
  lines: string[];
  button: string;
}

/** One issued ticket as the places `ask` message carries it. */
export interface IssuedTicket extends TicketAsk {
  id: string;
}

interface Pending<T> {
  ticket: IssuedTicket;
  run: () => T;
}

/** Confirms at most one pending operation at a time. */
export class PlaceTickets<T> {
  private next = 0;
  private pending: Pending<T> | null = null;

  /** Issues a ticket for a pending operation; any older ticket becomes stale. */
  ask(ask: TicketAsk, run: () => T): IssuedTicket {
    this.next += 1;
    const ticket: IssuedTicket = {
      id: `ticket-${this.next}`,
      title: ask.title,
      lines: [...ask.lines],
      button: ask.button,
    };
    this.pending = { ticket, run };
    return ticket;
  }

  /** Runs the pending operation once when the ticket matches; null for a stale or unknown ticket. */
  go(id: string): T | null {
    const pending = this.pending;
    if (pending === null || pending.ticket.id !== id) return null;
    this.pending = null;
    return pending.run();
  }

  /** Voids the pending ticket; true when one was waiting. */
  cancel(): boolean {
    const had = this.pending !== null;
    this.pending = null;
    return had;
  }

  /** Returns the ticket that is still waiting for an answer, copied so callers cannot edit it. */
  current(): IssuedTicket | null {
    const pending = this.pending;
    return pending ? { ...pending.ticket, lines: [...pending.ticket.lines] } : null;
  }
}
