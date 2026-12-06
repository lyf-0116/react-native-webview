import NavigationRoundState from '../navigationRoundState';

describe('NavigationRoundState', () => {
  test('only the active navigation round can close its own loading mask', () => {
    const round = new NavigationRoundState();

    round.begin('https://a.example/', 1);
    round.begin('https://b.example/', 2);

    // A late event from the previous round must not affect the current round.
    expect(round.isActiveRound('https://a.example/', 1, 'android')).toBe(false);
    expect(round.isActiveRound('https://b.example/', 2, 'android')).toBe(true);

    round.end();
    expect(round.isActiveRound('https://b.example/', 2, 'android')).toBe(false);
  });

  test('a redirected landing page stays in the same round despite the URL change', () => {
    const round = new NavigationRoundState();

    round.begin('https://login.example/start', 7);

    // Server-side redirect: the URL changed but the round identity did not.
    expect(round.isActiveRound('https://login.example/landing', 7, 'android')).toBe(true);
  });

  test('each navigation gets an independent identity', () => {
    const round = new NavigationRoundState();

    round.begin('https://main.example/', 10);
    // A third-party overlay navigation must not be answered on behalf of the
    // main page navigation.
    round.begin('https://overlay.example/deeplink', 11);

    expect(round.isActiveRound('https://main.example/', 10, 'ios')).toBe(false);
    expect(round.isActiveRound('https://overlay.example/deeplink', 11, 'ios')).toBe(true);
  });

  test('falls back to URL bookkeeping on native builds without round ids', () => {
    const round = new NavigationRoundState();

    round.begin('https://a.example/start');

    // Legacy Android behaviour: a finishing URL different from the starting URL
    // does not close the mask.
    expect(round.isActiveRound('https://a.example/landing', undefined, 'android')).toBe(false);
    expect(round.isActiveRound('https://a.example/start', undefined, 'android')).toBe(true);

    // iOS never applied the URL restriction.
    expect(round.isActiveRound('https://a.example/landing', undefined, 'ios')).toBe(true);
  });
});
