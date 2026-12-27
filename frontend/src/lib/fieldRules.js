// Every form field is required unless it is a notes-style field or explicitly marked optional.
const OPTIONAL = /(note|comment|remark|photo|file|attachment|other_detail)/i;
export const isRequired = (f) => (f.required === false || f.optional ? false : f.required || !OPTIONAL.test(f.key || ""));
