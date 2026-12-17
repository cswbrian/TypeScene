import assert from "node:assert/strict";
import test from "node:test";
import { warnIfSaving } from "./save-lock.ts";

test("warnIfSaving asks the browser to confirm leaving", () => {
  let prevented = false;
  const event = {
    preventDefault() {
      prevented = true;
    },
    returnValue: "unset",
  };
  warnIfSaving(event);
  assert.equal(prevented, true);
  assert.equal(event.returnValue, "");
});
