//
//  SettingsStore.swift
//  Shared (Extension)
//
//  앱과 Safari 확장이 함께 쓰는 설정·프로필 저장소 (App Group UserDefaults).
//  JS 쪽 진입점은 common.js의 settingsStore.
//

import Foundation

enum SettingsStore {

    private static let key = "settings"

    /// App Group 이름은 플랫폼마다 달라서(iOS: group.…, macOS: 팀 ID 접두어) 각 Info.plist에 둔다.
    private static let defaults: UserDefaults = {
        let group = Bundle.main.object(forInfoDictionaryKey: "AppGroupIdentifier") as? String
        return group.flatMap { UserDefaults(suiteName: $0) } ?? .standard
    }()

    static func load() -> [String: Any] {
        defaults.dictionary(forKey: key) ?? [:]
    }

    /// 넘어온 키만 덮어쓴다 (storage.sync.set과 같은 동작).
    static func merge(_ items: [String: Any]) {
        var settings = load()
        for (name, value) in items {
            settings[name] = propertyListValue(value)
        }
        defaults.set(settings, forKey: key)
    }

    /// JS에서 온 `{action: "get"}` / `{action: "set", items: {…}}` 요청을 처리하고 현재 설정 전체를 돌려준다.
    static func handle(_ message: Any?) -> [String: Any] {
        let message = message as? [String: Any]
        if message?["action"] as? String == "set", let items = message?["items"] as? [String: Any] {
            merge(items)
        }
        return load()
    }

    /// UserDefaults에 넣을 수 없는 값(null 등)을 걸러낸다.
    private static func propertyListValue(_ value: Any) -> Any? {
        switch value {
        case let array as [Any]:
            return array.compactMap(propertyListValue)
        case let dictionary as [String: Any]:
            return dictionary.compactMapValues(propertyListValue)
        case is String, is NSNumber:
            return value
        default:
            return nil
        }
    }

}
