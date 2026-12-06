//
//  SafariWebExtensionHandler.swift
//  Shared (Extension)
//
//  Created by 박정섭 on 2024. 7. 15..
//

import SafariServices

/// 확장(common.js의 settingsStore)이 보낸 네이티브 메시지를 받아 공유 저장소를 읽고 쓴다.
class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {

    func beginRequest(with context: NSExtensionContext) {
        let request = context.inputItems.first as? NSExtensionItem
        let message = request?.userInfo?[SFExtensionMessageKey]

        let response = NSExtensionItem()
        response.userInfo = [ SFExtensionMessageKey: [ "data": SettingsStore.handle(message) ] ]

        context.completeRequest(returningItems: [ response ], completionHandler: nil)
    }

}
