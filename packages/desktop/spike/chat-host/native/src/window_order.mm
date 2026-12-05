// Spike-only N-API addon: NSWindow child ordering + frame animation.
#include <node_api.h>

#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>

#include <cmath>

namespace {

NSWindow* windowFromValue(napi_env env, napi_value value) {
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
  NSView* view = (__bridge NSView*)ptr;
  return view.window;
}

napi_value makeBoolean(napi_env env, bool value) {
  napi_value result = nullptr;
  napi_get_boolean(env, value, &result);
  return result;
}

napi_value throwError(napi_env env, const char* message) {
  napi_throw_error(env, nullptr, message);
  return nullptr;
}

napi_value OrderBelow(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return throwError(env, "orderBelow(parent, child) expects two window handles");
  }
  NSWindow* parent = windowFromValue(env, args[0]);
  NSWindow* child = windowFromValue(env, args[1]);
  if (parent == nil || child == nil) return throwError(env, "invalid NSWindow handle");
  [parent addChildWindow:child ordered:NSWindowBelow];
  return makeBoolean(env, true);
}

napi_value Detach(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return throwError(env, "detach(parent, child) expects two window handles");
  }
  NSWindow* parent = windowFromValue(env, args[0]);
  NSWindow* child = windowFromValue(env, args[1]);
  if (parent == nil || child == nil) return throwError(env, "invalid NSWindow handle");
  [parent removeChildWindow:child];
  return makeBoolean(env, true);
}

bool readRect(napi_env env, napi_value value, NSRect* out) {
  napi_value x, y, w, h;
  double dx, dy, dw, dh;
  if (napi_get_named_property(env, value, "x", &x) != napi_ok) return false;
  if (napi_get_named_property(env, value, "y", &y) != napi_ok) return false;
  if (napi_get_named_property(env, value, "width", &w) != napi_ok) return false;
  if (napi_get_named_property(env, value, "height", &h) != napi_ok) return false;
  if (napi_get_value_double(env, x, &dx) != napi_ok) return false;
  if (napi_get_value_double(env, y, &dy) != napi_ok) return false;
  if (napi_get_value_double(env, w, &dw) != napi_ok) return false;
  if (napi_get_value_double(env, h, &dh) != napi_ok) return false;

  // Electron rects are top-left origin in the global screen space; AppKit frames
  // are bottom-left origin relative to the primary display.
  NSScreen* primary = [[NSScreen screens] firstObject];
  CGFloat screenHeight = primary != nil ? primary.frame.size.height : 0;
  out->origin.x = dx;
  out->origin.y = screenHeight - (dy + dh);
  out->size.width = dw;
  out->size.height = dh;
  return true;
}

napi_value SetFrame(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return throwError(env, "setFrame(handle, rect) expects a handle and a rect");
  }
  NSWindow* window = windowFromValue(env, args[0]);
  NSRect frame;
  if (window == nil) return throwError(env, "invalid NSWindow handle");
  if (!readRect(env, args[1], &frame)) return throwError(env, "invalid rect");
  // A plain setFrame: does not cancel an in-flight animator animation; a
  // zero-duration animator setFrame replaces it at the current frame.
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
    return throwError(env, "animateFrame(handle, rect, durationMs)");
  }
  NSWindow* window = windowFromValue(env, args[0]);
  NSRect frame;
  double durationMs = 0;
  if (window == nil) return throwError(env, "invalid NSWindow handle");
  if (!readRect(env, args[1], &frame)) return throwError(env, "invalid rect");
  if (napi_get_value_double(env, args[2], &durationMs) != napi_ok) {
    return throwError(env, "invalid duration");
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

napi_value DebugOrder(napi_env env, napi_callback_info info) {
  // Front-to-back window numbers of visible windows, for z-order assertions.
  NSArray<NSWindow*>* windows = [NSApp orderedWindows];
  napi_value array = nullptr;
  napi_create_array_with_length(env, windows.count, &array);
  uint32_t index = 0;
  for (NSWindow* window in windows) {
    napi_value number = nullptr;
    napi_create_int32(env, (int32_t)window.windowNumber, &number);
    napi_set_element(env, array, index++, number);
  }
  return array;
}

napi_value WindowNumber(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 1) {
    return throwError(env, "windowNumber(handle)");
  }
  NSWindow* window = windowFromValue(env, args[0]);
  if (window == nil) return throwError(env, "invalid NSWindow handle");
  napi_value result = nullptr;
  napi_create_int32(env, (int32_t)window.windowNumber, &result);
  return result;
}

#define EXPORT(name, fn)                                                     \
  do {                                                                       \
    napi_value jsFn = nullptr;                                               \
    napi_create_function(env, name, NAPI_AUTO_LENGTH, fn, nullptr, &jsFn);   \
    napi_set_named_property(env, exports, name, jsFn);                       \
  } while (0)

napi_value Init(napi_env env, napi_value exports) {
  EXPORT("orderBelow", OrderBelow);
  EXPORT("detach", Detach);
  EXPORT("animateFrame", AnimateFrame);
  EXPORT("setFrame", SetFrame);
  EXPORT("isSupported", IsSupported);
  EXPORT("_debugOrder", DebugOrder);
  EXPORT("_windowNumber", WindowNumber);
  return exports;
}

}  // namespace

NAPI_MODULE(NODE_GYP_MODULE_NAME, Init)
