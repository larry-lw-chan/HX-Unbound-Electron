// The shared link-bridge host for live look: it reports the bridge capability from the Floor's
// own capabilities and the device-lease state, owns the one persistent live-look tool session, and
// hands the bridge off (releases the session) before a hardware lease takes the device.

import type { BridgeCapability } from "../../../shared/types/floorLookLive";

export interface BridgeCapabilityLike {
  bridgePort?: boolean;
  liveLook?: boolean;
}

/** What the bridge host can hand off and take up again: the persistent worker session. */
export interface BridgeSession {
  stop(): void;
}

export class LinkBridgeHost {
  private session: BridgeSession | null = null;
  private leases = 0;
  private lost = false;
  private released = 0;

  /** The bridge as the player sees it: no port, lost, busy under a lease, or available. */
  capability(state: BridgeCapabilityLike): BridgeCapability {
    if (state.bridgePort !== true) return "no-bridge-port";
    if (this.lost) return "lost";
    return this.leases > 0 ? "busy" : "available";
  }

  /** Whether a live look may run now: the reported port and live-look capability, and no lease held. */
  canRun(state: BridgeCapabilityLike): boolean {
    return state.bridgePort === true && state.liveLook === true && !this.lost && this.leases === 0;
  }

  /** Registers the persistent tool session this host releases before a lease and when the link goes. */
  setSession(session: BridgeSession | null): void {
    this.session = session;
  }

  /** A hardware lease is about to take the device: release the persistent session first. */
  holdLease(): void {
    this.leases += 1;
    if (this.leases !== 1) return;
    this.session?.stop();
    this.released += 1;
  }

  /** A hardware lease ended: the bridge may be taken up again. */
  releaseLease(): void {
    this.leases = Math.max(0, this.leases - 1);
  }

  /** The Floor link went away: the bridge is lost until the next connection reports it again. */
  markLost(): void {
    this.lost = true;
    this.session?.stop();
  }

  /** A fresh connection reported its capabilities: a lost bridge is available again. */
  markConnected(): void {
    this.lost = false;
  }

  /** How many times a lease has made the host release its session. */
  get holdCount(): number {
    return this.released;
  }

  /** Closes the persistent session and forgets it. */
  close(): void {
    this.session?.stop();
    this.session = null;
  }
}
