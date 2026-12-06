/**
 * State machine that scopes the WebView loading mask to a single navigation
 * round.
 *
 * Every top-frame navigation is tagged by the native side with a unique
 * `navigationIdentifier`. The mask opened by one round can only be closed by
 * an event belonging to that same round, so:
 * - a late finish / progress / error event from a previous navigation can
 *   never dismiss the mask of the navigation currently in flight;
 * - server-side redirects, which keep the same round identity while changing
 *   the URL, still close the mask opened by the original URL;
 * - each navigation (including ones started from an embedded third-party
 *   overlay) is tracked independently instead of being attributed to the main
 *   page.
 *
 * Native binaries that do not emit `navigationIdentifier` fall back to the
 * historical URL-based bookkeeping (on Android, the mask only closed when the
 * finishing URL matched the starting URL).
 */
export default class NavigationRoundState {
  private activeIdentifier = 0;
  private startUrl: string | null = null;

  begin(url: string, navigationIdentifier?: number): void {
    if (navigationIdentifier) {
      this.activeIdentifier = navigationIdentifier;
      return;
    }
    this.startUrl = url;
  }

  isActiveRound(url: string, navigationIdentifier: number | undefined, platform: string): boolean {
    if (navigationIdentifier) {
      return navigationIdentifier === this.activeIdentifier;
    }
    // Backwards-compatible behaviour for older native builds.
    return platform !== 'android' || url === this.startUrl;
  }

  end(): void {
    this.activeIdentifier = 0;
    this.startUrl = null;
  }
}
