// Pure status and notice text: each view's status line, library empty state and the firmware notice.

// ---- the session's status line: each view its own --------------------------------------------------------------------
// Levels and the NAM library share one session, whose status text stays the last one said until another is: after
// Levels' "Undone: 1 preset(s) are back as they were." the Library showed it under Put on the Floor (sweep 2026-11-24).
// A text belongs to the page the session was on when it first came (page: 'level' or 'library'); the same text sent
// again later keeps its page. track: {text, page}.
export function workbenchStatusOwner(track, text, page) {
  text = typeof text === 'string' ? text : '';
  return track && track.text === text ? track : {text, page};
}
// What one view shows of it: the text when it is that view's, else nothing.
export const workbenchStatusFor = (track, page) => (track && track.page === page ? track.text : '');
// What the NAM library page and the Captures drawer say besides their captures (v0.7.2): trouble, the library's own
// problem this launch (workbench.library_problem: it could not be read, or found), said above the list and never
// replaced by "No captures yet"; empty, the line where no capture is listed (words: the list's own {empty, none}).
// total: the captures the list has, shown: those its search and filters leave.
export function workbenchLibraryWords(lib, total, shown, words) {
  const problem = lib && typeof lib === 'object' && lib.problem && typeof lib.problem === 'object' ? lib.problem : null;
  const trouble = problem && typeof problem.text === 'string' ? problem.text : '';
  return {trouble, empty: shown ? '' : total ? words.none : trouble ? '' : words.empty};
}
// The firmware notice (workbench.firmware_notice: the Floor did not say which firmware it runs this launch), until its
// OK: '' when there is none, or it was dismissed (the same words).
export function workbenchFirmwareNote(options, dismissed) {
  const text = options && typeof options === 'object' && typeof options.firmwareNotice === 'string' ? options.firmwareNotice : '';
  return text && text !== dismissed ? text : '';
}
