export function warnIfSaving(event: { preventDefault(): void; returnValue: unknown }) {
  event.preventDefault();
  event.returnValue = "";
}

export function leaveToPhoto(
  win: {
    removeEventListener(type: "beforeunload", listener: typeof warnIfSaving): void;
    location: { assign(url: string): void };
  },
  photoId: string,
) {
  win.removeEventListener("beforeunload", warnIfSaving);
  win.location.assign(`/photos/${photoId}`);
}
