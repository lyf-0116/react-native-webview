/* Temporary validation harness for the WebViewShared state-machine fix. */

jest.mock('react-native', () => ({
  Linking: {
    openURL: jest.fn().mockResolvedValue(undefined),
    canOpenURL: jest.fn().mockResolvedValue(true),
  },
  View: 'View',
  Text: 'Text',
  ActivityIndicator: 'ActivityIndicator',
  Platform: { OS: 'android' },
  StyleSheet: { create: (styles) => styles },
}));

const { renderHook, act } = require('@testing-library/react');
const RN = require('react-native');
const { useWebViewLogic } = require('../WebViewShared');

const makeSyntheticEvent = (nativeEvent, { prevented = false } = {}) => {
  let isPrevented = prevented;
  return {
    nativeEvent,
    persist: jest.fn(),
    preventDefault: jest.fn(() => {
      isPrevented = true;
    }),
    isDefaultPrevented: jest.fn(() => isPrevented),
  };
};

const navigationNativeEvent = (url) => ({
  url,
  loading: false,
  title: 'title',
  canGoBack: false,
  canGoForward: false,
  lockIdentifier: 1,
  navigationType: 'click',
});

describe('useWebViewLogic error handling fix (temporary)', () => {
  afterEach(() => {
    RN.Platform.OS = 'android';
  });

  test('routes main-frame HTTP 4xx into ERROR with normalized domain/code', () => {
    const onHttpErrorProp = jest.fn();
    const { result } = renderHook(() =>
      useWebViewLogic({ originWhitelist: ['http://*', 'https://*'], onHttpErrorProp }),
    );

    const httpEvent = makeSyntheticEvent({
      url: 'https://www.example.com/missing',
      loading: false,
      title: '',
      canGoBack: false,
      canGoForward: false,
      description: 'Not Found',
      statusCode: 404,
    });

    act(() => {
      result.current.onHttpError(httpEvent);
    });

    expect(onHttpErrorProp).toHaveBeenCalledWith(httpEvent);
    expect(result.current.viewState).toBe('ERROR');
    expect(result.current.lastErrorEvent).toMatchObject({
      code: 404,
      domain: 'https://www.example.com',
      description: 'Not Found',
      url: 'https://www.example.com/missing',
    });
  });

  test('finish after an HTTP error keeps ERROR on Android when url matches', () => {
    const { result } = renderHook(() =>
      useWebViewLogic({ originWhitelist: ['http://*', 'https://*'] }),
    );
    const url = 'https://www.example.com/missing';

    act(() => {
      result.current.onLoadingStart(makeSyntheticEvent(navigationNativeEvent(url)));
    });
    act(() => {
      result.current.onHttpError(
        makeSyntheticEvent({ url, description: '', statusCode: 500 }),
      );
    });
    expect(result.current.viewState).toBe('ERROR');

    act(() => {
      result.current.onLoadingFinish(makeSyntheticEvent(navigationNativeEvent(url)));
    });

    expect(result.current.viewState).toBe('ERROR');
    expect(result.current.lastErrorEvent).toMatchObject({
      code: 500,
      domain: 'https://www.example.com',
      description: 'HTTP error 500',
    });
  });

  test('finish after an HTTP error keeps ERROR on iOS regardless of url', () => {
    RN.Platform.OS = 'ios';
    const { result } = renderHook(() =>
      useWebViewLogic({ originWhitelist: ['http://*', 'https://*'] }),
    );

    act(() => {
      result.current.onHttpError(
        makeSyntheticEvent({ url: 'https://ios.example.com/404', statusCode: 404 }),
      );
    });
    act(() => {
      result.current.onLoadingFinish(
        makeSyntheticEvent(navigationNativeEvent('https://ios.example.com/404')),
      );
    });

    expect(result.current.viewState).toBe('ERROR');
    expect(result.current.lastErrorEvent.domain).toBe('https://ios.example.com');
  });

  test('Android loading error without domain falls back to url origin', () => {
    const { result } = renderHook(() =>
      useWebViewLogic({ originWhitelist: ['http://*', 'https://*'] }),
    );
    const url = 'https://android.example.com/page';

    // Android emits finish before the error for network failures.
    act(() => {
      result.current.onLoadingStart(makeSyntheticEvent(navigationNativeEvent(url)));
    });
    act(() => {
      result.current.onLoadingFinish(makeSyntheticEvent(navigationNativeEvent(url)));
    });
    expect(result.current.viewState).toBe('IDLE');

    const errorEvent = makeSyntheticEvent({
      url,
      loading: false,
      title: '',
      canGoBack: false,
      canGoForward: false,
      code: -2,
      description: 'net::ERR_NAME_NOT_RESOLVED',
    });
    act(() => {
      result.current.onLoadingError(errorEvent);
    });

    expect(result.current.viewState).toBe('ERROR');
    expect(result.current.lastErrorEvent).toMatchObject({
      code: -2,
      domain: 'https://android.example.com',
      description: 'net::ERR_NAME_NOT_RESOLVED',
    });
  });

  test('a new load start clears the error guard and finish returns to IDLE', () => {
    const { result } = renderHook(() =>
      useWebViewLogic({ originWhitelist: ['http://*', 'https://*'] }),
    );

    act(() => {
      result.current.onHttpError(
        makeSyntheticEvent({ url: 'https://example.com/404', statusCode: 404 }),
      );
    });
    expect(result.current.viewState).toBe('ERROR');

    act(() => {
      result.current.onLoadingStart(
        makeSyntheticEvent(navigationNativeEvent('https://example.com/ok')),
      );
    });
    act(() => {
      result.current.onLoadingFinish(
        makeSyntheticEvent(navigationNativeEvent('https://example.com/ok')),
      );
    });

    expect(result.current.viewState).toBe('IDLE');
  });

  test('imperative reload (setViewState LOADING) re-arms finish reset', () => {
    const { result } = renderHook(() =>
      useWebViewLogic({ originWhitelist: ['http://*', 'https://*'] }),
    );

    act(() => {
      result.current.onHttpError(
        makeSyntheticEvent({ url: 'https://example.com/404', statusCode: 404 }),
      );
    });
    expect(result.current.viewState).toBe('ERROR');

    act(() => {
      result.current.setViewState('LOADING');
    });
    expect(result.current.viewState).toBe('LOADING');

    act(() => {
      result.current.onLoadingFinish(
        makeSyntheticEvent(navigationNativeEvent('https://example.com/404')),
      );
    });
    expect(result.current.viewState).toBe('IDLE');
  });

  test('preventDefault in onError suppresses the built-in ERROR panel', () => {
    const onError = jest.fn((event) => event.preventDefault());
    const { result } = renderHook(() =>
      useWebViewLogic({ originWhitelist: ['http://*', 'https://*'], onError }),
    );

    const event = makeSyntheticEvent({
      url: 'https://example.com/broken',
      code: -1,
      description: 'boom',
    });
    act(() => {
      result.current.onLoadingError(event);
    });

    expect(onError).toHaveBeenCalledWith(event);
    expect(result.current.viewState).toBe('IDLE');
    expect(result.current.lastErrorEvent).toBeNull();
  });

  test('whitelist rejection still reports shouldStart false with no lock id', () => {
    const loadRequest = jest.fn();
    const { createOnShouldStartLoadWithRequest } = require('../WebViewShared');
    const handler = createOnShouldStartLoadWithRequest(
      loadRequest,
      ['https://*'],
    );

    act(() => {
      handler({ nativeEvent: { url: 'custom://outside.example/', lockIdentifier: undefined } });
    });

    return new Promise((resolve) => setImmediate(resolve)).then(() => {
      expect(loadRequest).toHaveBeenCalledWith(false, 'custom://outside.example/', undefined);
    });
  });
});
