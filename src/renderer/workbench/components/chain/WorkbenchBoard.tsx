// Renders the main signal-chain board, including tiles, drop slots, wiring, previews, and drag ghosts.

import { traceRender } from "../../../shared/dev/renderTrace";
import type { CSSProperties, ReactNode } from "react";
import FallbackImage from "../../../shared/components/FallbackImage";
import { WORKBENCH_NOTE_GAP, workbenchNoteRoom } from "../../../../domain/workbench/index";
import { useChainDrag } from "../../hooks/useChainDrag";
import { useOptionalWorkbenchRuntime, useOptionalWorkbenchStore } from "../../WorkbenchContext";
import { endTone3000 } from "../../services/TonePreviewService";
import { useShallow } from "zustand/react/shallow";
import type { WorkbenchActions } from "../../WorkbenchFacade";
import type { BoardEndpoint, BoardModel, BoardNode, BoardPath, BoardPreview, BoardTile } from "../../board-models";
import { BOARD_JACK, BOARD_MIX, BOARD_SPLIT, boardGeometry } from "./WorkbenchBoardChrome";
import { FlowHead, StageHead } from "./WorkbenchBoardHeads";
import { BlockDragGhost, LibraryDragGhost } from "./WorkbenchBoardGhosts";
import ChainMultiSelect from "./ChainMultiSelect";

const R = 14;
const NO_ALLOWED: number[] = [];

/** Implements the `PreviewBanner` helper in the workbench board module. */
function PreviewBanner({
  preview,
  actions,
  ask,
}: {
  preview: BoardPreview;
  actions: Partial<WorkbenchActions>;
  ask: (name: string, value?: unknown) => void;
}) {
  const free = preview.free || [];
  return (
    <div className="pvbanner">
      <span className="dot" />
      <b>
        Previewing {preview.tone}
        {preview.blockName ? " on " + preview.blockName + ", Path " + ((preview.blockDsp ?? 0) + 1) : ""}
      </b>
      <small>Nothing is saved.</small>
      <span className="sp" />
      <button className="btn sm" title="Open TONE3000 again" onClick={() => actions.chainBackTone?.()}>
        Back to TONE3000
      </button>
      <button
        className="btn sm pri"
        style={{ "--c": "176 112 224" } as CSSProperties}
        disabled={!free.length}
        title={
          free.length
            ? "Load it into slot " +
              free[0] +
              " (the lowest free one) and keep it on this block. The preset is not saved."
            : "No free slot on the Floor: free one in the NAM library first."
        }
        onClick={() => ask("tray", { do: "save", trial: preview.trial, slot: free[0] })}
      >
        Load on Floor
      </button>
      {!preview.kept ? (
        <button className="btn sm" onClick={() => ask("tray", { do: "keep", trial: preview.trial })}>
          Keep on this PC
        </button>
      ) : null}
      <button
        className="btn sm stop"
        title="End the preview: the block plays its own capture again"
        onClick={() => endTone3000(ask, preview.trial)}
      >
        Stop
      </button>
    </div>
  );
}

interface WorkbenchBoardProps {
  data?: BoardModel;
  actions?: Partial<WorkbenchActions>;
  ask?: (name: string, value?: unknown) => void;
}

/** Implements the `WorkbenchBoard` helper in the workbench board module. */
export default function WorkbenchBoard({ data: given, actions, ask }: WorkbenchBoardProps = {}) {
  traceRender("WorkbenchBoard");
  const context = useOptionalWorkbenchRuntime();
  const board = useOptionalWorkbenchStore((state) => state.board);
  const model = given || board;
  const act: Partial<WorkbenchActions> = actions || context?.actions || {};
  const send: (name: string, value?: unknown) => void = ask || context?.ask || (() => {});
  const libraryDrag = useOptionalWorkbenchStore(
    useShallow((state) => ({
      active: Boolean(state.libraryDrag),
      target: state.libraryDrag?.target ?? null,
      allowed: state.libraryDrag?.allowed ?? NO_ALLOWED,
      dragClass: state.libraryDrag?.dragClass ?? "",
    })),
  );
  const { drag, beginBlock, beginNode, justDragged } = useChainDrag({
    /** Handles the move event. */
    onMove: (block, target) => act.chainMove && act.chainMove(block, target),
    /** Handles the move node event. */
    onMoveNode: (dsp, id, gap) => act.chainMoveNode && act.chainMoveNode(dsp, id, gap),
  });
  if (!model) return <section className="board" id="board" aria-label="Signal chain" />;
  const data = model;
  const { layout, width, sizes } = data;
  const g = boardGeometry(width);
  const branchY = sizes.YA + 44;
  const nowKey = data.nowKey;
  const dragging = !!drag || !!libraryDrag?.active;

  /** Implements the `tile` helper in the workbench board module. */
  const tile = (block: BoardTile | null, place: number, y: number, lane: number): ReactNode => {
    if (!block) return null;
    const on = block.block.dsp + "|" + block.block.id === nowKey;
    const previewing = data.preview && data.preview.blockKey === block.block.dsp + "|" + block.block.id;
    const libraryOver =
      libraryDrag?.target &&
      libraryDrag.target.kind === "tile" &&
      libraryDrag.target.dsp === block.block.dsp &&
      libraryDrag.target.id === block.block.id;
    const className =
      "tile" +
      (block.enabled ? "" : " off") +
      (on ? " on" : "") +
      (block.block.id === "pending" ? " coming" : "") +
      (previewing ? " previewing" : "") +
      (layout === "stage" && block.gear ? " " + block.gear.join(" ") : "") +
      (block.isNam ? " nam-drop" : "") +
      (/\bImpulseResponse/.test(block.block.model || "") ? " ir-drop" : "") +
      (libraryOver ? " over" : "");
    return (
      <button
        key={block.block.id + "@" + place}
        className={className}
        style={
          {
            "--c": block.tint.join(" "),
            left: g.px(place) + "px",
            top: y - sizes.TILE_TOP + "px",
            width: g.tile + "px",
            height: sizes.TILE_H + "px",
          } as CSSProperties
        }
        data-dsp={block.block.dsp}
        data-lane={lane}
        data-place={place}
        data-id={block.block.id}
        title={block.name + (block.taken ? " (" + block.engine + ")" : "") + (block.enabled ? "" : ", bypassed")}
        onClick={() => {
          if (!justDragged.current) act.chainSelect?.(block.block);
        }}
        onPointerDown={(event) => beginBlock(event, block)}
      >
        <span className={"led" + (block.enabled ? "" : " off")} />
        <FallbackImage className="pic" urls={block.pictures} small={layout !== "stage"} loading="lazy" alt="" />
        <div className="strip">
          {block.name}
          <small>{block.kind}</small>
        </div>
        {previewing ? <span className="pvtag">PREVIEW</span> : null}
      </button>
    );
  };

  /** Implements the `slot` helper in the workbench board module. */
  const slot = (place: number, y: number, lane: number, path: BoardPath, offered = false): ReactNode => {
    const pick = data.pickingPlace;
    const picked = pick && pick.dsp === path.dsp && pick.lane === lane && pick.place === place;
    const target =
      drag &&
      drag.kind === "block" &&
      drag.target &&
      drag.target.dsp === path.dsp &&
      drag.target.lane === lane &&
      drag.target.place === place;
    const libraryTarget =
      libraryDrag?.target &&
      libraryDrag.target.kind === "slot" &&
      libraryDrag.target.dsp === path.dsp &&
      libraryDrag.target.lane === lane &&
      libraryDrag.target.place === place;
    const offPath = Boolean(libraryDrag?.active) && !libraryDrag?.allowed.includes(path.dsp);
    return (
      <button
        key={"slot" + path.dsp + ":" + lane + ":" + place}
        className={
          "slot spot" +
          (picked ? " picking" : "") +
          (offered ? " offered" : "") +
          (target || libraryTarget ? " over" : "") +
          (offPath ? " off-path" : "")
        }
        style={{
          left: g.px(place) + g.tile / 2 + "px",
          top: y + "px",
          visibility: offered && !dragging ? "hidden" : undefined,
        }}
        data-dsp={path.dsp}
        data-lane={lane}
        data-place={place}
        title={
          "Add a block here (Path " + (path.dsp + 1) + ", lane " + (lane ? "B" : "A") + ", place " + (place + 1) + ")"
        }
        aria-label={
          "Add a block here (Path " + (path.dsp + 1) + ", lane " + (lane ? "B" : "A") + ", place " + (place + 1) + ")"
        }
        onClick={() => act.chainPlace?.(path.dsp, lane, place)}
      >
        +
      </button>
    );
  };

  /** Implements the `io` helper in the workbench board module. */
  const io = (end: BoardEndpoint | null, y: number, right: boolean): ReactNode => {
    if (!end) return null;
    return (
      <button
        key={(right ? "o" : "i") + end.view.block.id}
        className={"tile io" + (end.view.block.dsp + "|" + end.view.block.id === nowKey ? " on" : "")}
        style={{ left: (right ? width - 64 : 0) + "px", top: y - 40 + "px" }}
        title={(end.view.block.id.startsWith("input") ? "Input: " : "Output: ") + (end.name || "none")}
        onClick={() => act.chainSelect?.(end.view.block)}
      >
        <span
          style={{ display: "contents", transform: right ? "scaleX(-1)" : undefined }}
          dangerouslySetInnerHTML={{ __html: BOARD_JACK }}
        />
        <div className="strip">{end.name || "—"}</div>
      </button>
    );
  };

  /** Implements the `node` helper in the workbench board module. */
  const node = (block: BoardNode | null, which: "split" | "join", p: BoardPath, x: number, y: number): ReactNode => {
    if (!block) return null;
    return (
      <span
        key={which}
        className={"node movable" + (block.block.dsp + "|" + which === nowKey ? " on" : "")}
        style={{ left: g.gap(x) + "px", top: y + "px" }}
        title={
          (which === "split" ? block.name : "Mixer") + ": click for its settings, drag it left or right along the path."
        }
        dangerouslySetInnerHTML={{ __html: which === "split" ? BOARD_SPLIT : BOARD_MIX }}
        onPointerDown={(event) => beginNode(event, p, which)}
        onClick={() => {
          if (!justDragged.current) act.chainSelect?.({ dsp: p.dsp, id: which });
        }}
      />
    );
  };

  /** Implements the `note` helper in the workbench board module. */
  const note = (block: BoardNode | null, which: "split" | "join", p: BoardPath, x: number, y: number): ReactNode => {
    if (!block) return null;
    const room = workbenchNoteRoom(which, g.gap(x), width, sizes.TAG);
    if (!room) return null;
    const left = which === "split" ? g.gap(x) - WORKBENCH_NOTE_GAP : g.gap(x) + WORKBENCH_NOTE_GAP;
    return (
      <div
        key={which + "note"}
        className={"note" + (which === "split" ? " r" : "")}
        style={{ left: left + "px", top: y + "px", maxWidth: room + "px" }}
        title={(which === "split" ? block.name : "Mixer") + ": " + block.note}
      >
        <b>{which === "split" ? block.name : "Mixer"}</b>
        <small>{block.note}</small>
      </div>
    );
  };

  const paths = data.paths.map((p: BoardPath) => {
    const bl = !!p.b;
    const from = p.from ?? 0;
    const to = p.to ?? 0;
    const wires = [`M32 ${sizes.YA}H${width - 32}`];
    const children: ReactNode[] = [];
    const laneB = p.b;
    if (laneB) {
      wires.push(
        `M${p.inputB ? "32 " + sizes.YB : g.gap(from) + " " + sizes.YA + "V" + (sizes.YB - R) + "Q" + g.gap(from) + " " + sizes.YB + " " + (g.gap(from) + R) + " " + sizes.YB}${p.outputB ? "H" + (width - 32) : "H" + (g.gap(to) - R) + "Q" + g.gap(to) + " " + sizes.YB + " " + g.gap(to) + " " + (sizes.YB - R) + "V" + sizes.YA}`,
      );
      for (let k = from; k < to; k++)
        children.push(laneB[k] ? tile(laneB[k] ?? null, k, sizes.YB, 1) : slot(k, sizes.YB, 1, p));
      if (p.inputB) children.push(io(p.inputB, sizes.YB, false));
      else if (p.split) {
        children.push(node(p.split, "split", p, from, sizes.YA));
        children.push(note(p.split, "split", p, from, sizes.YB));
      }
      if (p.outputB) children.push(io(p.outputB, sizes.YB, true));
      else if (p.join) {
        children.push(node(p.join, "join", p, to, sizes.YA));
        children.push(note(p.join, "join", p, to, sizes.YB));
      }
    }
    p.a.forEach((block: BoardTile | null, k: number) =>
      children.push(block ? tile(block, k, sizes.YA, 0) : slot(k, sizes.YA, 0, p)),
    );
    if (!bl) {
      children.push(
        <div
          key="laneb-hint"
          className="laneb-hint offered"
          style={{ top: branchY + "px", visibility: dragging ? "visible" : "hidden" }}
        />,
      );
      for (let k = 0; k < 8; k++) children.push(slot(k, branchY, 1, p, true));
    }
    if (p.input) children.push(io(p.input, sizes.YA, false));
    if (p.output) children.push(io(p.output, sizes.YA, true));
    const meter = data.dsp[p.dsp];
    const share = meter ? meter.share : null;
    return (
      <div className="path" key={p.dsp}>
        <div className="tag" title={bl ? "Lanes " + (p.dsp + 1) + "A and " + (p.dsp + 1) + "B" : ""}>
          <b>Path {p.dsp + 1}</b>
          <small className="num">
            DSP {p.dsp + 1}
            {share === null ? "" : " · " + share + "%"}
          </small>
          {share !== null ? (
            <span className={"meter " + (meter?.level || "")}>
              <i style={{ width: Math.min(100, share) + "%" }} />
            </span>
          ) : null}
        </div>
        <div
          className="grid8"
          data-two={bl ? "1" : ""}
          data-step={g.step}
          style={
            {
              height: (bl ? sizes.YB : sizes.YA) + sizes.TILE_H - sizes.TILE_TOP + "px",
              "--col": Math.max(60, Math.floor(g.step) - 8) + "px",
            } as CSSProperties
          }
        >
          <svg>
            {wires.map((d, index) => (
              <path key={index} className={index ? "b" : undefined} d={d} />
            ))}
          </svg>
          {children}
        </div>
      </div>
    );
  });

  return (
    <section
      className={
        "board" + (dragging ? " dragging" : "") + (libraryDrag?.active ? " " + (libraryDrag.dragClass || "") : "")
      }
      id="board"
      aria-label="Signal chain"
      style={{ "--gh": sizes.TILE_TOP + "px" } as CSSProperties}
    >
      {data.preview ? <PreviewBanner preview={data.preview} actions={act} ask={send} /> : null}
      <ChainMultiSelect model={model} ask={send} />
      {layout === "stage" ? <StageHead stage={data.stage} actions={act} /> : null}
      {layout === "classicplus" ? <FlowHead dsp={data.dsp} /> : null}
      {paths}
      {drag && drag.kind === "block" ? <BlockDragGhost drag={drag} /> : null}
      {libraryDrag?.active ? <LibraryDragGhost /> : null}
    </section>
  );
}
