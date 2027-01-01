// Adapts the stored-place service to the session's parity port: the session dispatch has already
// validated the `places` request, and the service answers read, copy, paste, insert, move and rename

import type { LiveParityPort } from "../../../domain/backend/live/liveParityDispatch";
import type { PlacesRequest } from "../../../shared/types/floorPlaces";
import type { PresetPlaceService } from "./PresetPlaceService";

/** Wraps one place service as the parity port the session dispatch hands validated actions to. */
export function placeParityPort(service: PresetPlaceService): LiveParityPort {
  return {
    /** Answers the validated places action, leaving other parity families to their own ports. */
    handle(name: string, value: unknown) {
      if (name !== "places") return undefined;
      return service.handle(value as PlacesRequest);
    },
  };
}
