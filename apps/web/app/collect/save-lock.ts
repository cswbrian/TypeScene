export function warnIfSaving(event: { preventDefault(): void; returnValue: unknown }) {
  event.preventDefault();
  event.returnValue = "";
}
