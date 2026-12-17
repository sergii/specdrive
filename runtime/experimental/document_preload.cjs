function installPreloadFixtures(win, documentPreloadProfile, documentPreloads) {
  if (documentPreloadProfile !== "push-fixture-cdp" || !documentPreloads.size) return;
  // Provide only the test-patchable surfaces. Never register a real service
  // worker, grant a permission or invent a subscription.
  if (!("Notification" in win)) {
    class FixtureNotification {
      constructor() { throw new win.DOMException("Notifications unavailable", "NotSupportedError"); }
      static get permission() { return "denied"; }
      static async requestPermission() { throw new win.DOMException("Notifications unavailable", "NotSupportedError"); }
    }
    Object.defineProperty(win, "Notification", {value:FixtureNotification, configurable:true});
  }
  if (!("serviceWorker" in win.navigator)) {
    const container = new win.EventTarget();
    container.getRegistration = async () => undefined;
    container.register = async () => { throw new win.DOMException("Service workers unavailable", "NotSupportedError"); };
    Object.defineProperty(win.navigator, "serviceWorker", {value:container, configurable:true});
  }
  for (const source of documentPreloads.values()) win.eval(source);
}

module.exports = { installPreloadFixtures };
