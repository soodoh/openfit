/** The largest file import accepts, checked by the server and before an upload. */
const MAX_IMPORT_CONTENT_MB = 50;
export const MAX_IMPORT_CONTENT_BYTES = MAX_IMPORT_CONTENT_MB * 1024 * 1024;
export const IMPORT_TOO_LARGE_MESSAGE = `Import content exceeds maximum allowed size of ${MAX_IMPORT_CONTENT_MB}MB`;
