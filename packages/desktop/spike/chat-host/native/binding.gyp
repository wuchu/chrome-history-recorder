{
  "targets": [
    {
      "target_name": "window_order_spike",
      "sources": ["src/window_order.mm"],
      "conditions": [
        ["OS=='mac'", {
          "xcode_settings": {
            "CLANG_CXX_LANGUAGE_STANDARD": "c++17",
            "MACOSX_DEPLOYMENT_TARGET": "11.0",
            "OTHER_CPLUSPLUSFLAGS": ["-std=c++17"]
          },
          "link_settings": {
            "libraries": ["-framework AppKit", "-framework QuartzCore"]
          }
        }]
      ],
      "defines": ["NAPI_VERSION=8"]
    }
  ]
}
