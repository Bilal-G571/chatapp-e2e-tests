# PM Interactions Test Stabilization Plan

## Executive Summary

This plan addresses critical stability issues in the PM interactions test suite while expanding coverage for comprehensive PM functionality validation. The current implementation suffers from fragile locators, excessive hardcoded waits, and non-deterministic behavior that leads to inconsistent test results.

## Current Issues Analysis

### 1. Critical Issues Requiring Immediate Attention

#### 1.1 Notification Bar Locator Typo
- **Issue**: `.notificattion_bar` (double 't') in [`pages/PmPage.js:25`](pages/PmPage.js:25)
- **Impact**: Tests will fail when attempting to interact with notifications
- **Priority**: Critical - Breaks notification functionality entirely

#### 1.2 Fragile SVG Selectors
- **Issue**: Hardcoded viewBox values in [`pages/PmPage.js:33-36`](pages/PmPage.js:33-36)
- **Examples**: 
  - `svg[viewBox="0 0 29.731 29.731"]` for call button
  - `svg[viewBox="0 0 76 76"]` for video call button
- **Impact**: UI changes will break selectors without clear indication
- **Priority**: High - Brittle maintenance burden

#### 1.3 Non-Deterministic Emoji Selection
- **Issue**: `.first()` usage in [`pages/PmPage.js:54`](pages/PmPage.js:54)
- **Impact**: Tests may select different emojis, causing inconsistent behavior
- **Priority**: High - Unreliable test execution

#### 1.4 Excessive Hardcoded Waits
- **Issue**: 35+ instances of `waitForTimeout()` throughout the codebase
- **Examples**: 
  - 3-second waits after simple actions
  - 10-second waits for UI transitions that could be verified
- **Impact**: Slow test execution and masking of real timing issues
- **Priority**: Medium - Performance and reliability

#### 1.5 Complex Video Evaluation Logic
- **Issue**: Complex video verification in [`e2e/PmInteractions.spec.js:60-88`](e2e/PmInteractions.spec.js:60-88)
- **Impact**: Hard to debug and maintain, scattered across test files
- **Priority**: Medium - Code organization and maintainability

## 2. Comprehensive Test Plan

### Phase 1: Critical Fixes (High Priority)

#### 1.1 Fix Notification Bar Locator
**Target**: [`pages/PmPage.js:25`](pages/PmPage.js:25)
```javascript
// Before:
this.notificationBar = page.locator('.notificattion_bar');

// After:
this.notificationBar = page.locator('.notification_bar');
```

#### 1.2 Improve SVG Selector Strategy
**Target**: [`pages/PmPage.js:33-36`](pages/PmPage.js:33-36)
```javascript
// Before:
this.callButton = this.topRightBtns.locator('a').filter({ 
  has: page.locator('svg[viewBox="0 0 29.731 29.731"]') 
});

// After:
this.callButton = this.topRightBtns.locator('a[title="Call"]');
this.videoCallButton = this.topRightBtns.locator('a[title="Video Call"]');
this.screenShareButton = this.topRightBtns.locator('a[title="Share Screen"]');
```

#### 1.3 Implement Deterministic Emoji Selection
**Target**: [`pages/PmPage.js:54`](pages/PmPage.js:54)
```javascript
// Before:
this.firstEmojiButton = page.locator('button.epr-btn.epr-emoji').first();

// After:
this.emojiButtons = page.locator('button.epr-btn.epr-emoji');
this.selectEmojiByAltText = (altText) => 
  this.emojiButtons.filter({ hasText: altText }).first();
```

#### 1.4 Replace Hardcoded Waits with Explicit Waits
**Target**: Throughout [`pages/PmPage.js`](pages/PmPage.js) and [`e2e/PmInteractions.spec.js`](e2e/PmInteractions.spec.js)
```javascript
// Before:
await page.waitForTimeout(3000);

// After:
await expect(element).toBeVisible();
await expect(element).toHaveClass(/expected-class/);
```

### Phase 2: Enhanced Test Cases (Medium Priority)

#### 2.1 Error Handling and Edge Cases
- **Network interruption handling** during calls
- **User disconnection scenarios** mid-conversation
- **Permission rejection flows** for camera/microphone
- **Message delivery failures** and recovery
- **Concurrent PM initiation** between same users
- **Session timeout handling** during long calls

#### 2.2 Performance and Load Testing
- **Multiple concurrent PM sessions** (3+ users)
- **Large message volume** (>100 messages in session)
- **Memory usage monitoring** during extended calls
- **Network latency simulation** for call quality
- **Device resource utilization** during video calls

#### 2.3 Accessibility and Usability Testing
- **Screen reader compatibility** for PM interface
- **Keyboard navigation** through PM controls
- **Color contrast verification** for text and backgrounds
- **Font size responsiveness** across devices
- **Touch interface support** for mobile PM interactions

### Phase 3: Improved Locator Strategies (Medium Priority)

#### 3.1 Role-Based Selectors
```javascript
// Replace generic selectors with ARIA roles
this.sendMessageButton = page.getByRole('button', { name: 'Send' });
this.emojiPicker = page.getByRole('dialog', { name: 'Emoji Picker' });
this.callControls = page.getByRole('group', { name: 'Call Controls' });
```

#### 3.2 Data Attributes for Stability
```javascript
// Add data-test attributes for stable selectors
this.chatInput = page.locator('[data-testid="pm-chat-input"]');
this.sendButton = page.locator('[data-testid="send-message-button"]');
this.callButton = page.locator('[data-testid="audio-call-button"]');
```

#### 3.3 Text Content-Based Selectors
```javascript
// Use visible text when available
this.notificationItem = page.getByText(`${nickname} has sent you a PM.`);
this.callStatus = page.getByText('Ringing');
this.errorMessage = page.getByText('Connection failed');
```

### Phase 4: Performance Optimization (Low Priority)

#### 4.1 Wait Time Reduction Strategy
- **Implement smart polling** for dynamic content
- **Use Playwright's auto-wait** capabilities
- **Set appropriate timeouts** based on operation complexity
- **Remove redundant waits** between actions

#### 4.2 Test Execution Optimization
- **Parallelize independent test sections**
- **Implement test data caching** where possible
- **Optimize browser launch configuration**
- **Reduce screenshot frequency** for passing tests

#### 4.3 Video Verification Optimization
**Target**: [`e2e/PmInteractions.spec.js:60-88`](e2e/PmInteractions.spec.js:60-88)
```javascript
// Abstract video verification into a dedicated utility class
export class MediaVerificationHelper {
  static async verifyVideoStream(page, nickname, expectedState = true) {
    // Centralized video verification logic
  }
  
  static async verifyAudioStream(page, nickname, expectedState = true) {
    // Centralized audio verification logic
  }
}
```

## 3. Additional Test Scenarios

### 3.1 PM Lifecycle Testing
- **PM creation and termination** flows
- **User status changes** during active PM
- **Presence updates** across multiple sessions
- **History persistence** after PM closure
- **Search functionality** within PM history

### 3.2 Integration Testing
- **PM with group chat** transitions
- **File sharing** within PM sessions
- **Screen sharing** integration
- **Recording functionality** during calls
- **External service integration** (calendar, etc.)

### 3.3 Security and Privacy Testing
- **End-to-end encryption** verification
- **User permission boundaries** validation
- **Data privacy compliance** checks
- **Session hijacking prevention**
- **Authentication token management**

## 4. Implementation Strategy

### 4.1 Priority Order
1. **Critical fixes** (Phase 1) - Immediate implementation
2. **Enhanced test cases** (Phase 2) - Next iteration
3. **Locator improvements** (Phase 3) - Gradual rollout
4. **Performance optimization** (Phase 4) - Final phase

### 4.2 Risk Assessment
- **Low risk**: Typo fixes, selector improvements
- **Medium risk**: Wait time optimization, video verification refactoring
- **High risk**: New test case additions (require thorough validation)

### 4.3 Success Metrics
- **Test stability**: >95% pass rate consistently
- **Execution time**: 30% reduction in total test duration
- **Maintenance burden**: 50% reduction in locator-related fixes
- **Coverage expansion**: 200% increase in edge case coverage

## 5. Recommended Next Steps

1. **Implement critical fixes** immediately to restore basic functionality
2. **Create backup of current implementation** before making changes
3. **Establish regression testing** protocol for each change
4. **Document new locator strategies** for team reference
5. **Set up performance benchmarks** before optimization changes

## 6. Timeline and Resources

### 6.1 Estimated Duration
- **Critical fixes**: 1-2 days
- **Enhanced test cases**: 3-4 days
- **Locator improvements**: 2-3 days
- **Performance optimization**: 2-3 days
- **Total**: 8-12 days

### 6.2 Required Resources
- **Development time**: 1-2 developers
- **Testing time**: QA team for validation
- **Environment**: Stable staging environment
- **Tools**: Playwright, performance monitoring tools

---

*This plan will be reviewed and updated based on implementation progress and discovered issues during the stabilization process.*