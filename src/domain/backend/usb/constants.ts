// Line 6 Helix USB wire constants, ported from the former Python backend.

export const VID_LINE6 = 0x0e41;
export const PRODUCTS: Readonly<Record<number, string>> = {
  0x4248: "Helix Floor",
  0x424a: "Helix LT",
};

export interface ServiceAddress {
  readonly local: number;
  readonly remote: number;
  readonly svc: number;
}

export const EDITOR: ServiceAddress = { local: 0x1000, remote: 0x03ed, svc: 6 };
export const LIBRARIAN: ServiceAddress = { local: 0x1001, remote: 0x03ef, svc: 2 };
export const NOTIFY: ServiceAddress = { local: 0x1002, remote: 0x03f0, svc: 4 };

export const K_SEQ = 0x66;
export const K_CMD = 0x64;
export const K_PARAMS = 0x65;
export const K_STATUS = 0x67;
export const K_RESULT = 0x68;
export const K_ERR = 0x6f;
export const K_SETLIST = 0x6b;
export const K_PRESET = 0x6c;
export const K_NAME = 0x6d;
export const K_PBLOB = 0x6e;
export const K_MODIFIED = 0x75;

export const CMD_LOAD_PRESET = 0x14;
export const CMD_SET_EDITBUF = 0x15;
export const CMD_GET_EDITBUF = 0x16;
export const CMD_GET_CURRENT = 0x17;
export const CMD_READ_SETTING = 0x18;
export const CMD_WRITE_SETTING = 0x19;
export const CMD_SAVE_PRESET = 0x47;
export const CMD_ALL_SETTINGS = 0x55;
export const CMD_LIB_PRESET_LIST = 0x01;
export const CMD_LIB_RENAME_SETLIST = 0x03;
export const CMD_LIB_READ_PRESET = 0x04;
export const CMD_LIB_RENAME_PRESET = 0x06;
export const CMD_LIB_WRITE_PRESET = 0x08;
export const INFO_COMMAND = 0x4f;
export const K_ENTRY_7B = 0x7b;
export const K_ENTRY_7C = 0x7c;
export const K_ENTRY_7D = 0x7d;

export const CMD_SET_MODEL = 40;
export const CMD_SET_PARAM = 30;
export const CMD_SET_ENABLED = 41;
export const CMD_CLEAR_BLOCK = 28;
export const CMD_SELECT_BLOCK = 78;
export const K_BLOCK = 98;
export const K_COMMIT = 29;
export const K_SETTING_ID = 118;
export const K_PATH = 26;
export const K_PARAM_INDEX = 28;
export const K_VALUE = 119;
export const K_ENABLED = 59;
export const K_MODEL_REF = 100;
export const K_PAIRED = 23;
export const K_MODEL = 25;
export const K_PAIRED_MODEL = 26;

export const OP_END = 254;
export const OP_BEGIN = 255;
export const OP_LIST_SETLISTS = 0;
export const OP_LIST_PRESETS = 1;
export const OP_READY = 112;
export const OP_LIST_IRS = 13;
export const OP_UPLOAD_IR = 9;
export const OP_RENAME_IR = 10;
export const OP_IR_DESCRIPTOR = 12;
export const OP_IR_SAMPLES = 11;
export const OP_CLEAR_IR = 15;
export const K_ARGS = 101;
export const K_IR_SLOT = 112;
export const K_IR_CHECKSUM = 113;
export const K_IR_SAMPLES = 110;
export const K_IR_FORMAT_A = 114;
export const K_IR_FORMAT_B = 115;
export const IR_MAX_SAMPLES = 2048;
export const IR_POLL_SECONDS = 0.4;
export const IR_WAIT_SECONDS = 30.0;

export const K_NOTIFY_EVENT = 0x69;
export const K_NOTIFY_PAYLOAD = 0x6a;
export const K_NOTIFY_DSP = 0x1d;
export const NOTIFY_EVENT_PARAM = 0x1e;
export const NOTIFY_EVENT_BYPASS = 0x31;
export const NOTIFY_EVENT_PRESET_LOADED = 4;
export const NOTIFY_EVENT_COMPLETION = 20;

export const F_SYN = 0x01;
export const F_FIN = 0x02;
export const F_DATA = 0x04;
export const F_WIN = 0x08;
export const F_HB = 0x10;
export const F_HBREQ = 0x20;
export const RX_BUF = 0x1000;
export const HB_INTERVAL = 1.0;

export const PENDING = Symbol("usb-pending");
export type Pending = typeof PENDING;

export const CMD_LIB_FAVOURITES = 0x70;
export const CMD_LIB_FAVOURITE_READ = 0x71;
export const CMD_LIB_FAVOURITE_WRITE = 0x72;
export const CMD_LIB_FAVOURITE_DELETE = 0x74;
export const CMD_LIB_FAVOURITE_RENAME = 0x75;
export const CMD_USE_FAVOURITE = 0x76;
export const CMD_SAVE_FAVOURITE = 0x77;
export const K_INSERT = 0x1f;
export const K_FAVOURITE_DATA = 0x22;

export const CMD_READ_COMMAND = 0x30;
export const CMD_SET_COMMAND_TYPE = 0x43;
export const CMD_SET_COMMAND_VALUE = 0x44;
export const K_COMMAND_SOURCE = 0x18;
export const K_COMMAND_TYPE = 0x4d;
export const K_COMMAND_VALUES = 0x4e;
