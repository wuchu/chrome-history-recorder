// macOS window ordering and frame animation for the chat sidecar.
// Exposed through N-API (ABI-stable, no electron-rebuild required).
#include <node_api.h>

#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>
#import <objc/message.h>

#include <algorithm>
#include <cmath>
#include <string>
#include <vector>

/**
 * Container for a glass region. Returning nil from hitTest keeps the material
 * fully click-through so input always lands on the web views above it.
 */
@interface BMRGlassContainer : NSView
@end

@implementation BMRGlassContainer
- (NSView*)hitTest:(NSPoint)point {
  (void)point;
  return nil;
}
@end

namespace {

NSMutableDictionary<NSNumber*, NSView*>* gRegionContainers;
NSMutableDictionary<NSNumber*, NSView*>* gRegionEffects;
NSMutableDictionary<NSNumber*, NSView*>* gRegionTints;
NSMutableDictionary<NSNumber*, NSValue*>* gRegionFrames;
NSMutableDictionary<NSNumber*, NSValue*>* gRegionWindows;
int32_t gNextRegionId = 1;

void ensureRegionRegistry() {
  if (gRegionContainers != nil) return;
  gRegionContainers = [NSMutableDictionary dictionary];
  gRegionEffects = [NSMutableDictionary dictionary];
  gRegionTints = [NSMutableDictionary dictionary];
  gRegionFrames = [NSMutableDictionary dictionary];
  gRegionWindows = [NSMutableDictionary dictionary];
}

void runOnMain(dispatch_block_t block) {
  if ([NSThread isMainThread]) {
    block();
  } else {
    dispatch_sync(dispatch_get_main_queue(), block);
  }
}

NSWindow* windowFromHandle(napi_env env, napi_value value) {
  napi_valuetype type = napi_undefined;
  if (napi_typeof(env, value, &type) != napi_ok) return nil;
  void* ptr = nullptr;
  if (type == napi_external) {
    if (napi_get_value_external(env, value, &ptr) != napi_ok) return nil;
  } else {
    bool isBuffer = false;
    if (napi_is_buffer(env, value, &isBuffer) != napi_ok || !isBuffer) return nil;
    void* data = nullptr;
    size_t length = 0;
    if (napi_get_buffer_info(env, value, &data, &length) != napi_ok || length < sizeof(void*)) {
      return nil;
    }
    ptr = *reinterpret_cast<void**>(data);
  }
  if (ptr == nullptr) return nil;
  // Electron returns an NSView* on macOS; the owning window backs child ordering.
  NSView* view = (__bridge NSView*)ptr;
  return view.window;
}

bool readNumber(napi_env env, napi_value object, const char* key, double* out) {
  napi_value value = nullptr;
  if (napi_get_named_property(env, object, key, &value) != napi_ok) return false;
  return napi_get_value_double(env, value, out) == napi_ok;
}

bool readRect(napi_env env, napi_value value, NSRect* out) {
  double x = 0;
  double y = 0;
  double width = 0;
  double height = 0;
  if (!readNumber(env, value, "x", &x)) return false;
  if (!readNumber(env, value, "y", &y)) return false;
  if (!readNumber(env, value, "width", &width)) return false;
  if (!readNumber(env, value, "height", &height)) return false;

  // Electron rects are top-left origin in global screen space; AppKit frames are
  // bottom-left origin relative to the primary display.
  NSScreen* primary = [[NSScreen screens] firstObject];
  CGFloat screenHeight = primary != nil ? primary.frame.size.height : 0;
  out->origin.x = x;
  out->origin.y = screenHeight - (y + height);
  out->size.width = width;
  out->size.height = height;
  return true;
}

napi_value makeBoolean(napi_env env, bool value) {
  napi_value result = nullptr;
  napi_get_boolean(env, value, &result);
  return result;
}

napi_value fail(napi_env env, const char* message) {
  napi_throw_error(env, nullptr, message);
  return nullptr;
}

bool readOptionalNumber(napi_env env, napi_value object, const char* key, double* out) {
  napi_value value = nullptr;
  if (napi_get_named_property(env, object, key, &value) != napi_ok) return false;
  napi_valuetype type = napi_undefined;
  if (napi_typeof(env, value, &type) != napi_ok || type != napi_number) return false;
  return napi_get_value_double(env, value, out) == napi_ok;
}

bool readOptionalString(napi_env env, napi_value object, const char* key, std::string* out) {
  napi_value value = nullptr;
  if (napi_get_named_property(env, object, key, &value) != napi_ok) return false;
  napi_valuetype type = napi_undefined;
  if (napi_typeof(env, value, &type) != napi_ok || type != napi_string) return false;
  size_t length = 0;
  if (napi_get_value_string_utf8(env, value, nullptr, 0, &length) != napi_ok) return false;
  std::vector<char> buffer(length + 1, '\0');
  size_t written = 0;
  if (napi_get_value_string_utf8(env, value, buffer.data(), buffer.size(), &written) != napi_ok) {
    return false;
  }
  out->assign(buffer.data(), written);
  return true;
}

/** Region rects are content-view coordinates (top-left origin), not screen. */
bool readContentRect(napi_env env, napi_value value, NSRect* out) {
  double x = 0;
  double y = 0;
  double width = 0;
  double height = 0;
  if (!readNumber(env, value, "x", &x)) return false;
  if (!readNumber(env, value, "y", &y)) return false;
  if (!readNumber(env, value, "width", &width)) return false;
  if (!readNumber(env, value, "height", &height)) return false;
  if (!std::isfinite(x) || !std::isfinite(y) || !std::isfinite(width) ||
      !std::isfinite(height)) {
    return false;
  }
  out->origin.x = x;
  out->origin.y = y;
  out->size.width = std::max(0.0, width);
  out->size.height = std::max(0.0, height);
  return true;
}

NSColor* colorFromHex(NSString* hex, CGFloat alpha) {
  NSString* cleaned = [hex stringByReplacingOccurrencesOfString:@"#" withString:@""];
  if (cleaned.length != 6 && cleaned.length != 8) return nil;
  unsigned long long value = 0;
  NSScanner* scanner = [NSScanner scannerWithString:cleaned];
  if (![scanner scanHexLongLong:&value]) return nil;
  CGFloat red = 0;
  CGFloat green = 0;
  CGFloat blue = 0;
  if (cleaned.length == 8) {
    red = ((value >> 24) & 0xFF) / 255.0;
    green = ((value >> 16) & 0xFF) / 255.0;
    blue = ((value >> 8) & 0xFF) / 255.0;
    alpha *= ((value & 0xFF) / 255.0);
  } else {
    red = ((value >> 16) & 0xFF) / 255.0;
    green = ((value >> 8) & 0xFF) / 255.0;
    blue = (value & 0xFF) / 255.0;
  }
  return [NSColor colorWithSRGBRed:red green:green blue:blue alpha:alpha];
}

/** Flip a top-left content rect into the content view's coordinate space. */
NSRect frameInContentView(NSView* content, NSRect contentRect) {
  if (content == nil) return contentRect;
  if (content.isFlipped) return contentRect;
  CGFloat height = content.bounds.size.height;
  return NSMakeRect(contentRect.origin.x, height - contentRect.origin.y - contentRect.size.height,
                    contentRect.size.width, contentRect.size.height);
}

NSView* createGlassEffectView() {
  Class glassClass = NSClassFromString(@"NSGlassEffectView");
  if (glassClass != Nil) {
    NSView* effect = [[glassClass alloc] initWithFrame:NSZeroRect];
    if (effect != nil) return effect;
  }
  NSVisualEffectView* fallback = [[NSVisualEffectView alloc] initWithFrame:NSZeroRect];
  fallback.material = NSVisualEffectMaterialUnderWindowBackground;
  fallback.blendingMode = NSVisualEffectBlendingModeBehindWindow;
  fallback.state = NSVisualEffectStateFollowsWindowActiveState;
  return fallback;
}

void applyEffectOptions(NSNumber* key, CGFloat cornerRadius, NSString* tint, CGFloat tintAlpha) {
  NSView* effect = gRegionEffects[key];
  NSView* container = gRegionContainers[key];
  if (effect == nil || container == nil) return;

  if (cornerRadius > 0) {
    container.wantsLayer = YES;
    container.layer.cornerRadius = cornerRadius;
    container.layer.masksToBounds = YES;
  } else {
    container.layer.cornerRadius = 0;
    container.layer.masksToBounds = NO;
  }
  if ([effect respondsToSelector:NSSelectorFromString(@"setCornerRadius:")]) {
    [effect setValue:@(cornerRadius) forKey:@"cornerRadius"];
  }

  NSColor* color = tint.length > 0 ? colorFromHex(tint, tintAlpha) : nil;
  BOOL appliedTint = NO;
  if (color != nil && [effect respondsToSelector:NSSelectorFromString(@"setTintColor:")]) {
    [effect setValue:color forKey:@"tintColor"];
    appliedTint = YES;
  }

  NSView* tintView = gRegionTints[key];
  if (color != nil && !appliedTint) {
    if (tintView == nil) {
      tintView = [[NSView alloc] initWithFrame:container.bounds];
      tintView.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
      tintView.wantsLayer = YES;
      [container addSubview:tintView];
      gRegionTints[key] = tintView;
    }
    tintView.hidden = NO;
    tintView.layer.backgroundColor = color.CGColor;
  } else if (tintView != nil) {
    tintView.hidden = YES;
  }
}

void applyRegionFrame(NSNumber* key) {
  NSView* container = gRegionContainers[key];
  NSValue* frameValue = gRegionFrames[key];
  NSValue* windowValue = gRegionWindows[key];
  if (container == nil || frameValue == nil || windowValue == nil) return;
  NSWindow* window = (__bridge NSWindow*)windowValue.pointerValue;
  if (window == nil) return;
  NSRect rect;
  [frameValue getValue:&rect];
  container.frame = frameInContentView(window.contentView, rect);
}

void removeRegionById(NSNumber* key) {
  NSView* container = gRegionContainers[key];
  if (container != nil) [container removeFromSuperview];
  [gRegionContainers removeObjectForKey:key];
  [gRegionEffects removeObjectForKey:key];
  [gRegionTints removeObjectForKey:key];
  [gRegionFrames removeObjectForKey:key];
  [gRegionWindows removeObjectForKey:key];
}

napi_value IsGlassSupported(napi_env env, napi_callback_info info) {
  (void)info;
  return makeBoolean(env, NSClassFromString(@"NSGlassEffectView") != Nil);
}

napi_value IsReduceTransparencyEnabled(napi_env env, napi_callback_info info) {
  (void)info;
  return makeBoolean(env, [[NSWorkspace sharedWorkspace] accessibilityDisplayShouldReduceTransparency]);
}

napi_value AddRegion(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value args[3];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 3) {
    return fail(env, "addRegion(window, rect, options) expects three arguments");
  }
  NSWindow* window = windowFromHandle(env, args[0]);
  if (window == nil) return fail(env, "invalid NSWindow handle");
  NSRect rect;
  if (!readContentRect(env, args[1], &rect)) return fail(env, "invalid region rect");

  double cornerRadius = 0;
  double tintAlpha = 0.2;
  std::string tint;
  readOptionalNumber(env, args[2], "cornerRadius", &cornerRadius);
  readOptionalNumber(env, args[2], "tintAlpha", &tintAlpha);
  readOptionalString(env, args[2], "tint", &tint);
  cornerRadius = std::max(0.0, cornerRadius);
  tintAlpha = std::min(1.0, std::max(0.0, tintAlpha));

  ensureRegionRegistry();
  NSNumber* key = @(gNextRegionId++);
  NSString* tintString = tint.empty() ? nil : [NSString stringWithUTF8String:tint.c_str()];

  runOnMain(^{
    NSView* content = window.contentView;
    if (content == nil) return;
    BMRGlassContainer* container = [[BMRGlassContainer alloc] initWithFrame:NSZeroRect];
    container.wantsLayer = YES;
    NSView* effect = createGlassEffectView();
    effect.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [container addSubview:effect];
    if ([effect respondsToSelector:NSSelectorFromString(@"setTintColor:")] && tintString != nil) {
      NSColor* color = colorFromHex(tintString, tintAlpha);
      if (color != nil) [effect setValue:color forKey:@"tintColor"];
    }
    // Behind every web view; the transparent chrome canvas lets it show through.
    [content addSubview:container positioned:NSWindowBelow relativeTo:nil];

    gRegionContainers[key] = container;
    gRegionEffects[key] = effect;
    gRegionFrames[key] = [NSValue valueWithRect:rect];
    gRegionWindows[key] = [NSValue valueWithPointer:(__bridge void*)window];
    applyEffectOptions(key, cornerRadius, tintString ?: @"", tintAlpha);
    applyRegionFrame(key);
  });

  napi_value result = nullptr;
  napi_create_int32(env, key.intValue, &result);
  return result;
}

napi_value SetRegionFrame(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return fail(env, "setRegionFrame(id, rect) expects two arguments");
  }
  int32_t regionId = 0;
  if (napi_get_value_int32(env, args[0], &regionId) != napi_ok) {
    return fail(env, "invalid region id");
  }
  NSRect rect;
  if (!readContentRect(env, args[1], &rect)) return fail(env, "invalid region rect");

  ensureRegionRegistry();
  NSNumber* key = @(regionId);
  if (gRegionContainers[key] == nil) return makeBoolean(env, false);
  gRegionFrames[key] = [NSValue valueWithRect:rect];
  runOnMain(^{
    applyRegionFrame(key);
  });
  return makeBoolean(env, true);
}

napi_value SetRegionOptions(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return fail(env, "setRegionOptions(id, options) expects two arguments");
  }
  int32_t regionId = 0;
  if (napi_get_value_int32(env, args[0], &regionId) != napi_ok) {
    return fail(env, "invalid region id");
  }
  double cornerRadius = 0;
  double tintAlpha = 0.2;
  std::string tint;
  readOptionalNumber(env, args[1], "cornerRadius", &cornerRadius);
  readOptionalNumber(env, args[1], "tintAlpha", &tintAlpha);
  readOptionalString(env, args[1], "tint", &tint);
  cornerRadius = std::max(0.0, cornerRadius);
  tintAlpha = std::min(1.0, std::max(0.0, tintAlpha));

  ensureRegionRegistry();
  NSNumber* key = @(regionId);
  if (gRegionContainers[key] == nil) return makeBoolean(env, false);
  NSString* tintString = tint.empty() ? @"" : [NSString stringWithUTF8String:tint.c_str()];
  runOnMain(^{
    applyEffectOptions(key, cornerRadius, tintString, tintAlpha);
  });
  return makeBoolean(env, true);
}

napi_value RemoveRegion(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 1) {
    return fail(env, "removeRegion(id) expects a region id");
  }
  int32_t regionId = 0;
  if (napi_get_value_int32(env, args[0], &regionId) != napi_ok) {
    return fail(env, "invalid region id");
  }
  ensureRegionRegistry();
  NSNumber* key = @(regionId);
  if (gRegionContainers[key] == nil) return makeBoolean(env, false);
  runOnMain(^{
    removeRegionById(key);
  });
  return makeBoolean(env, true);
}

napi_value RemoveAllRegions(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 1) {
    return fail(env, "removeAllRegions(window) expects a window handle");
  }
  NSWindow* window = windowFromHandle(env, args[0]);
  ensureRegionRegistry();
  int32_t removed = 0;
  if (window != nil) {
    NSValue* target = [NSValue valueWithPointer:(__bridge void*)window];
    NSMutableArray<NSNumber*>* matches = [NSMutableArray array];
    for (NSNumber* key in gRegionWindows) {
      NSValue* owner = gRegionWindows[key];
      if (owner.pointerValue == target.pointerValue) [matches addObject:key];
    }
    runOnMain(^{
      for (NSNumber* key in matches) {
        removeRegionById(key);
      }
    });
    removed = (int32_t)matches.count;
  }
  napi_value result = nullptr;
  napi_create_int32(env, removed, &result);
  return result;
}

napi_value OrderBelow(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return fail(env, "orderBelow(parent, child) expects two window handles");
  }
  NSWindow* parent = windowFromHandle(env, args[0]);
  NSWindow* child = windowFromHandle(env, args[1]);
  if (parent == nil || child == nil) return fail(env, "invalid NSWindow handle");
  [parent addChildWindow:child ordered:NSWindowBelow];
  return makeBoolean(env, true);
}

napi_value Detach(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return fail(env, "detach(parent, child) expects two window handles");
  }
  NSWindow* parent = windowFromHandle(env, args[0]);
  NSWindow* child = windowFromHandle(env, args[1]);
  if (parent == nil || child == nil) return fail(env, "invalid NSWindow handle");
  [parent removeChildWindow:child];
  return makeBoolean(env, true);
}

napi_value SetFrame(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return fail(env, "setFrame(handle, rect) expects a handle and a rect");
  }
  NSWindow* window = windowFromHandle(env, args[0]);
  NSRect frame;
  if (window == nil) return fail(env, "invalid NSWindow handle");
  if (!readRect(env, args[1], &frame)) return fail(env, "invalid rect");

  // A plain setFrame: does not cancel a running animator animation; a
  // zero-duration animator setFrame replaces it at the requested frame.
  [NSAnimationContext runAnimationGroup:^(NSAnimationContext* context) {
    context.duration = 0;
    context.timingFunction = nil;
    [[window animator] setFrame:frame display:YES];
  }
      completionHandler:^{
      }];
  return makeBoolean(env, true);
}

napi_value AnimateFrame(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value args[3];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 3) {
    return fail(env, "animateFrame(handle, rect, durationMs)");
  }
  NSWindow* window = windowFromHandle(env, args[0]);
  NSRect frame;
  double durationMs = 0;
  if (window == nil) return fail(env, "invalid NSWindow handle");
  if (!readRect(env, args[1], &frame)) return fail(env, "invalid rect");
  if (napi_get_value_double(env, args[2], &durationMs) != napi_ok) {
    return fail(env, "invalid duration");
  }
  if (durationMs < 0) durationMs = 0;

  [NSAnimationContext runAnimationGroup:^(NSAnimationContext* context) {
    context.duration = durationMs / 1000.0;
    context.timingFunction =
        [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseInEaseOut];
    [[window animator] setFrame:frame display:YES];
  }
      completionHandler:^{
      }];
  return makeBoolean(env, true);
}

napi_value IsSupported(napi_env env, napi_callback_info info) {
  return makeBoolean(env, true);
}

#define EXPORT(name, fn)                                                   \
  do {                                                                     \
    napi_value jsFn = nullptr;                                             \
    napi_create_function(env, name, NAPI_AUTO_LENGTH, fn, nullptr, &jsFn); \
    napi_set_named_property(env, exports, name, jsFn);                     \
  } while (0)

napi_value Init(napi_env env, napi_value exports) {
  EXPORT("orderBelow", OrderBelow);
  EXPORT("detach", Detach);
  EXPORT("animateFrame", AnimateFrame);
  EXPORT("setFrame", SetFrame);
  EXPORT("isSupported", IsSupported);
  EXPORT("isGlassSupported", IsGlassSupported);
  EXPORT("isReduceTransparencyEnabled", IsReduceTransparencyEnabled);
  EXPORT("addRegion", AddRegion);
  EXPORT("setRegionFrame", SetRegionFrame);
  EXPORT("setRegionOptions", SetRegionOptions);
  EXPORT("removeRegion", RemoveRegion);
  EXPORT("removeAllRegions", RemoveAllRegions);
  return exports;
}

}  // namespace

NAPI_MODULE(NODE_GYP_MODULE_NAME, Init)
