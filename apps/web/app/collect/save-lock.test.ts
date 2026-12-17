import assert from "node:assert/strict";
import test from "node:test";
import { leaveToPhoto, warnIfSaving } from "./save-lock.ts";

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

test("leaveToPhoto drops the leave warning before opening the photo page", () => {
  const steps: string[] = [];
  leaveToPhoto({
    removeEventListener(type, listener) {
      assert.equal(type, "beforeunload");
      assert.equal(listener, warnIfSaving);
      steps.push("unlock");
    },
    location: {
      assign(url) {
        steps.push(url);
      },
    },
  }, "abc123");
  assert.deepEqual(steps, ["unlock", "/photos/abc123"]);
});
