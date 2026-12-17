import sharp from "sharp";

// shortcut: vinext stubs this module as unknown, drop the cast if that stub goes away.
export default sharp as (input?: unknown) => any;
