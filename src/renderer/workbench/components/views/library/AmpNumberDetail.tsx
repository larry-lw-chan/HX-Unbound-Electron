// The library capture detail's one-number section: shows the amp number with its versions and
// states, opens the number picker, confirms replacing another amp, confirms the presets using the
// number before a take-off and shows the refusal notice.

import { useState } from "react";

import type { AmpNumber } from "../../../../../shared/types/floorCapture";
import type { CaptureKind } from "../../../../../shared/types/floorFirmware";
import { ampNumberChoices } from "../../../services/AmpNumberView";
import { AmpRefusalDialog, AmpReplaceDialog, AmpUsersDialog } from "../../floor-parity/AmpNumberDialogs";
import AmpNumberPanel from "../../floor-parity/AmpNumberPanel";
import AmpNumberPicker from "../../floor-parity/AmpNumberPicker";

interface PendingSend {
  number: number;
  versions: CaptureKind[];
}

interface AmpNumberFlow {
  picking: boolean;
  pending: PendingSend | null;
  takingOff: boolean;
  refusing: boolean;
  openPicker: () => void;
  closePicker: () => void;
  choose: (number: number, versions: CaptureKind[]) => void;
  takeOff: () => void;
  replace: (send: boolean) => void;
  takingOffConfirm: (take: boolean) => void;
  closeRefusal: () => void;
}

export interface AmpNumberDetailProps {
  amp: AmpNumber;
  /** Every amp number the Floor's list and the library know. */
  amps: readonly AmpNumber[];
  /** The amp's library name. */
  name: string;
  /** Stored presets that use the number: a take-off asks about them first. */
  users?: readonly string[];
  /** Why a change is refused (a preset playing the number, or an unreadable scan). */
  refusal?: string | null;
  /** Sends the ticked versions to the chosen number. */
  onSend?: (number: number, versions: CaptureKind[]) => void;
  /** Takes the number off after the confirmation. */
  onTakeOff?: () => void;
}

/** Holds the open dialog and the pick, confirmation and take-off steps of the amp number section. */
function useAmpNumberFlow({ amp, amps, users = [], refusal, onSend, onTakeOff }: AmpNumberDetailProps): AmpNumberFlow {
  const [picking, setPicking] = useState(false);
  const [pending, setPending] = useState<PendingSend | null>(null);
  const [takingOff, setTakingOff] = useState(false);
  const [refusing, setRefusing] = useState(false);
  const choose = (number: number, versions: CaptureKind[]): void => {
    setPicking(false);
    if (ampNumberChoices(amps, amp.number)[number - 1]?.kind === "other") setPending({ number, versions });
    else onSend?.(number, versions);
  };
  const takeOff = (): void => {
    if (refusal) setRefusing(true);
    else if (users.length > 0) setTakingOff(true);
    else onTakeOff?.();
  };
  return {
    picking,
    pending,
    takingOff,
    refusing,
    openPicker: () => setPicking(true),
    closePicker: () => setPicking(false),
    choose,
    takeOff,
    replace: (send) => {
      if (send && pending) onSend?.(pending.number, pending.versions);
      setPending(null);
    },
    takingOffConfirm: (take) => {
      setTakingOff(false);
      if (take) onTakeOff?.();
    },
    closeRefusal: () => setRefusing(false),
  };
}

interface AmpModalSubject {
  amp: AmpNumber;
  amps: readonly AmpNumber[];
  name: string;
  users: readonly string[];
  refusal?: string | null;
}

/** The number picker of the amp number flow. */
function PickerModal({ subject, flow }: { subject: AmpModalSubject; flow: AmpNumberFlow }) {
  return (
    <AmpNumberPicker
      amps={subject.amps}
      amp={subject.amp}
      name={subject.name}
      onSend={flow.choose}
      onClose={flow.closePicker}
    />
  );
}

/** The replace confirmation for a number that holds another amp. */
function ReplaceModal({ subject, flow }: { subject: AmpModalSubject; flow: AmpNumberFlow }) {
  const pending = flow.pending;
  if (!pending) return null;
  return (
    <AmpReplaceDialog
      number={pending.number}
      name={subject.name}
      replaces={subject.amps.find((item) => item.number === pending.number)?.ampId ?? null}
      users={subject.users}
      onConfirm={() => flow.replace(true)}
      onCancel={() => flow.replace(false)}
    />
  );
}

/** The take-off confirmation naming the presets that use the number. */
function TakeOffModal({ subject, flow }: { subject: AmpModalSubject; flow: AmpNumberFlow }) {
  return (
    <AmpUsersDialog
      action="take-off"
      number={subject.amp.number}
      users={subject.users}
      message={`Number ${subject.amp.number} is used by ${subject.users.join(", ")}.`}
      onConfirm={() => flow.takingOffConfirm(true)}
      onCancel={() => flow.takingOffConfirm(false)}
    />
  );
}

/** Renders the dialogs the amp number flow currently has open. */
function AmpNumberModals({ subject, flow }: { subject: AmpModalSubject; flow: AmpNumberFlow }) {
  return (
    <>
      {flow.picking ? <PickerModal subject={subject} flow={flow} /> : null}
      {flow.pending ? <ReplaceModal subject={subject} flow={flow} /> : null}
      {flow.takingOff ? <TakeOffModal subject={subject} flow={flow} /> : null}
      {flow.refusing && subject.refusal ? (
        <AmpRefusalDialog number={subject.amp.number} reason={subject.refusal} onClose={flow.closeRefusal} />
      ) : null}
    </>
  );
}

/** Shows one amp number and runs its picker, replace confirmation and take-off confirmation. */
export default function AmpNumberDetail(props: AmpNumberDetailProps) {
  const flow = useAmpNumberFlow(props);
  const subject: AmpModalSubject = {
    amp: props.amp,
    amps: props.amps,
    name: props.name,
    users: props.users ?? [],
    refusal: props.refusal,
  };
  return (
    <>
      <AmpNumberPanel amp={props.amp} onChooseNumber={flow.openPicker} onTakeOff={flow.takeOff} />
      <AmpNumberModals subject={subject} flow={flow} />
    </>
  );
}
