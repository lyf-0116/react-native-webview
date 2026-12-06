#import "RNCWebViewDecisionManager.h"

/**
 * Wraps a single WKWebView navigation decision handler together with the
 * bookkeeping that makes it safe to resolve exactly once.
 *
 * - `resolved` guards against the same WKNavigationAction decision handler
 *   being invoked twice (e.g. a third-party overlay whose JS emits duplicate
 *   navigation events, where the JS side would otherwise answer twice and two
 *   native pages would get pushed from a single tap).
 * - `timeoutTimer` guarantees a decision even when the JS side never replies
 *   (e.g. a scheme the host app does not handle), so the WebView is never left
 *   waiting forever and subsequent navigations keep working without restarting
 *   the app.
 */
@implementation RNCWebViewDecisionHandler

- (instancetype)initWithHandler:(DecisionBlock)handler timeout:(NSTimeInterval)timeout {
    if (self = [super init]) {
        _handler = [handler copy];
        _resolved = NO;
        __weak typeof(self) weakSelf = self;
        _timeoutTimer = [NSTimer scheduledTimerWithTimeInterval:timeout
                                                        repeats:NO
                                                          block:^(__unused NSTimer *timer) {
            RNCWebViewDecisionHandler *strongSelf = weakSelf;
            RNCWebViewDecisionManager *manager = strongSelf.manager;
            if (manager) {
                [manager resolveLockIdentifier:strongSelf.lockIdentifier result:YES];
            } else {
                [strongSelf resolveWithResult:YES];
            }
        }];
    }
    return self;
}

- (BOOL)resolveWithResult:(BOOL)shouldStart {
    @synchronized (self) {
        if (_resolved) {
            return NO;
        }
        _resolved = YES;
        [_timeoutTimer invalidate];
        _timeoutTimer = nil;
    }
    // Invoked outside @synchronized to avoid re-entrancy deadlocks.
    _handler(shouldStart);
    return YES;
}

- (void)dealloc {
    [_timeoutTimer invalidate];
}

@end

/**
 * Thread-safe singleton that manages navigation decision handlers for WKWebView.
 *
 * This class bridges async navigation decisions between:
 * - WKWebView delegate (main thread) - stores decision handlers
 * - React Native bridge (background thread) - resolves decisions from JS
 *
 * All public methods use @synchronized for thread safety since they access
 * shared state (nextLockIdentifier and decisionHandlers) from different threads.
 */
@implementation RNCWebViewDecisionManager

@synthesize nextLockIdentifier;
@synthesize decisionHandlers;

// Mirrors the Android SHOULD_OVERRIDE_URL_LOADING_TIMEOUT: if JS never
// resolves the navigation, allow it by default instead of hanging the WebView.
static const NSTimeInterval kDecisionTimeout = 0.25;

+ (id)getInstance {
    static RNCWebViewDecisionManager *lockManager = nil;
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        lockManager = [[self alloc] init];
    });
    return lockManager;
}

/**
 * Stores a decision handler and returns a unique identifier.
 * Called from the main thread (WKNavigationDelegate).
 * @synchronized ensures atomic increment + insertion.
 */
- (int)setDecisionHandler:(DecisionBlock)decisionHandler {
    int lockIdentifier;
    @synchronized (self) {
        lockIdentifier = self.nextLockIdentifier++;
        RNCWebViewDecisionHandler *handler =
            [[RNCWebViewDecisionHandler alloc] initWithHandler:decisionHandler timeout:kDecisionTimeout];
        handler.manager = self;
        handler.lockIdentifier = lockIdentifier;
        [self.decisionHandlers setObject:handler forKey:@(lockIdentifier)];
    }
    return lockIdentifier;
}

/**
 * Resolves a pending navigation decision.
 * Called from the RN bridge thread (background) when JS responds.
 *
 * Duplicate or late replies for the same lock are ignored: the underlying
 * WKWebView decision handler can run at most once.
 */
- (void) setResult:(BOOL)shouldStart
 forLockIdentifier:(int)lockIdentifier {
    [self resolveLockIdentifier:lockIdentifier result:shouldStart];
}

- (void)resolveLockIdentifier:(int)lockIdentifier result:(BOOL)shouldStart {
    RNCWebViewDecisionHandler *handler;
    @synchronized (self) {
        handler = [self.decisionHandlers objectForKey:@(lockIdentifier)];
        if (handler == nil) {
            RCTLogInfo(@"Navigation decision lock %d not found (already resolved or timed out)", lockIdentifier);
            return;
        }
        [self.decisionHandlers removeObjectForKey:@(lockIdentifier)];
    }
    [handler resolveWithResult:shouldStart];
}

- (id)init {
  if (self = [super init]) {
      self.nextLockIdentifier = 1;
      self.decisionHandlers = [[NSMutableDictionary<NSNumber *, RNCWebViewDecisionHandler *> alloc] init];
  }
  return self;
}

- (void)dealloc {}

@end
