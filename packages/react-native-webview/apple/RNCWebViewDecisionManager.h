#import <Foundation/Foundation.h>
#import <React/RCTLog.h>
#import <WebKit/WebKit.h>

typedef void (^DecisionBlock)(BOOL);

@interface RNCWebViewDecisionHandler : NSObject

@property (nonatomic, copy) DecisionBlock handler;
@property (nonatomic, assign) BOOL resolved;
@property (nonatomic, strong, nullable) NSTimer *timeoutTimer;
@property (nonatomic, weak, nullable) RNCWebViewDecisionManager *manager;
@property (nonatomic, assign) int lockIdentifier;

- (instancetype)initWithHandler:(DecisionBlock)handler timeout:(NSTimeInterval)timeout;

@end

@interface RNCWebViewDecisionManager : NSObject {
    int nextLockIdentifier;
    NSMutableDictionary<NSNumber *, RNCWebViewDecisionHandler *> *decisionHandlers;
}

@property (nonatomic) int nextLockIdentifier;
@property (nonatomic, retain) NSMutableDictionary<NSNumber *, RNCWebViewDecisionHandler *> *decisionHandlers;

+ (id)      getInstance;

- (int)setDecisionHandler:(DecisionBlock)handler;
- (void)    setResult:(BOOL)shouldStart
    forLockIdentifier:(int)lockIdentifier;
- (void)    resolveLockIdentifier:(int)lockIdentifier result:(BOOL)shouldStart;
@end
