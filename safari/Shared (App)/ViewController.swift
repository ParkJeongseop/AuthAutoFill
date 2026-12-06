//
//  ViewController.swift
//  Shared (App)
//
//  Created by 박정섭 on 2024. 7. 15..
//

import WebKit
import SafariServices

#if os(iOS)
import UIKit
typealias PlatformViewController = UIViewController
#elseif os(macOS)
import Cocoa
typealias PlatformViewController = NSViewController
#endif

let extensionBundleIdentifier = "com.parkjeongseop.AuthAutofill.Extension"

/// 확장 팝업 화면(popup.html)을 그대로 띄우는 설정 화면.
/// 팝업 스크립트가 쓰는 확장 API(i18n, storage.sync)는 `bridgeScript`가 흉내 내고,
/// 저장소는 확장과 공유하는 `SettingsStore`로 연결한다.
class ViewController: PlatformViewController, WKNavigationDelegate, WKScriptMessageHandlerWithReply {

    @IBOutlet var webView: WKWebView!

    override func viewDidLoad() {
        super.viewDidLoad()

        self.webView.navigationDelegate = self

        let userContentController = self.webView.configuration.userContentController
        userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "controller")
        userContentController.addUserScript(WKUserScript(source: bridgeScript(), injectionTime: .atDocumentStart, forMainFrameOnly: true))

        self.webView.loadFileURL(Bundle.main.url(forResource: "popup", withExtension: "html")!, allowingReadAccessTo: Bundle.main.resourceURL!)

        // Safari에서 돌아오면 확장 켜짐 상태와 설정 내용을 갱신한다.
#if os(iOS)
        let didBecomeActive = UIApplication.didBecomeActiveNotification
#elseif os(macOS)
        let didBecomeActive = NSApplication.didBecomeActiveNotification
#endif
        NotificationCenter.default.addObserver(forName: didBecomeActive, object: nil, queue: .main) { [weak self] _ in
            self?.refreshExtensionState()
            // 그 사이 확장에서 바뀐 설정(허용한 사이트 등)을 화면에 반영한다.
            self?.webView.evaluateJavaScript("refreshFromStore()")
        }
    }

    // MARK: - 팝업 화면 연결

    /// 페이지 스크립트보다 먼저 실행되어 `browser`(i18n, storage.sync)와 `authAutofillApp`을 만든다.
    private func bridgeScript() -> String {
        let language = Locale.preferredLanguages.first?.hasPrefix("ko") == true ? "ko" : "en"
        let messagesURL = Bundle.main.url(forResource: "messages", withExtension: "json", subdirectory: "_locales/\(language)")
        let messages = messagesURL.flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? "{}"

#if os(iOS)
        let platform = "ios"
        var canOpenSettings = false
        if #available(iOS 26.2, *) {
            canOpenSettings = true
        }
#elseif os(macOS)
        let platform = "mac"
        let canOpenSettings = true
#endif

        return """
        (function () {
            const messages = \(messages);
            const post = function (body) {
                return window.webkit.messageHandlers.controller.postMessage(body);
            };
            // messages.json의 $NAME$ 자리표시자를 인자로 바꾼다 (browser.i18n.getMessage와 같은 규칙)
            const getMessage = function (key, substitutions) {
                const entry = messages[key];
                if (!entry) {
                    return '';
                }
                const args = substitutions === undefined ? [] : [].concat(substitutions);
                const argument = function (match, index) {
                    return args[index - 1] === undefined ? '' : args[index - 1];
                };
                return entry.message.replace(/\\$(\\w+)\\$/g, function (match, name) {
                    const placeholder = (entry.placeholders || {})[name.toLowerCase()];
                    return placeholder ? placeholder.content.replace(/\\$(\\d)/g, argument) : match;
                });
            };

            document.documentElement.lang = '\(language)';
            window.authAutofillApp = { platform: '\(platform)', canOpenSettings: \(canOpenSettings) };
            window.browser = {
                i18n: { getMessage: getMessage },
                storage: {
                    sync: {
                        get: function (callback) {
                            post({ action: 'get' }).then(callback);
                        },
                        set: function (items, callback) {
                            post({ action: 'set', items: items }).then(function () {
                                if (callback) {
                                    callback();
                                }
                            });
                        },
                    },
                },
            };
        })();
        """
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true else {
            replyHandler(nil, "not allowed")
            return
        }

        if (message.body as? [String: Any])?["action"] as? String == "openSettings" {
            openExtensionSettings()
            replyHandler(nil, nil)
            return
        }

        replyHandler(SettingsStore.handle(message.body), nil)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        refreshExtensionState()
    }

    /// 번들 안의 화면만 연다.
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(navigationAction.request.url?.isFileURL == true ? .allow : .cancel)
    }

    // MARK: - Safari 확장 상태

    /// 확장이 켜져 있는지 확인해 화면에 알린다. iOS는 26.2부터 확인할 수 있다.
    private func refreshExtensionState() {
#if os(iOS)
        if #available(iOS 26.2, *) {
            SFSafariExtensionManager.getStateOfExtension(withIdentifier: extensionBundleIdentifier) { [weak self] state, error in
                DispatchQueue.main.async {
                    self?.showExtensionState(error == nil ? state?.isEnabled : nil)
                }
            }
        }
#elseif os(macOS)
        SFSafariExtensionManager.getStateOfSafariExtension(withIdentifier: extensionBundleIdentifier) { [weak self] state, error in
            DispatchQueue.main.async {
                self?.showExtensionState(error == nil ? state?.isEnabled : nil)
            }
        }
#endif
    }

    private func showExtensionState(_ enabled: Bool?) {
        let argument = enabled.map { $0 ? "true" : "false" } ?? "null"
        self.webView.evaluateJavaScript("setExtensionState(\(argument))")
    }

    private func openExtensionSettings() {
#if os(iOS)
        if #available(iOS 26.2, *) {
            SFSafariSettings.openExtensionsSettings(forIdentifiers: [extensionBundleIdentifier])
        }
#elseif os(macOS)
        SFSafariApplication.showPreferencesForExtension(withIdentifier: extensionBundleIdentifier)
#endif
    }

}
