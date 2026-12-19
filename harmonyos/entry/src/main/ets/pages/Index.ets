import { webview } from '@kit.ArkWeb';
import { picker, fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { common } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { promptAction } from '@kit.ArkUI';

/** Native helpers exposed to the editor as window.codexusHarmony */
class HarmonyBridge {
  private context: common.UIAbilityContext;

  constructor(context: common.UIAbilityContext) {
    this.context = context;
  }

  /** Receives an exported file as base64, then lets the user choose where to keep it. */
  saveFile(name: string, base64: string): string {
    const helper = new util.Base64Helper();
    const bytes: Uint8Array = helper.decodeSync(base64);
    const tmp = `${this.context.cacheDir}/${name}`;
    const out = fs.openSync(tmp, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
    fs.writeSync(out.fd, bytes.buffer);
    fs.closeSync(out);

    const options = new picker.DocumentSaveOptions();
    options.newFileNames = [name];
    new picker.DocumentViewPicker(this.context).save(options).then((uris: Array<string>) => {
      if (uris.length === 0) return;
      const src = fs.openSync(tmp, fs.OpenMode.READ_ONLY);
      const dst = fs.openSync(uris[0], fs.OpenMode.WRITE_ONLY);
      fs.copyFileSync(src.fd, dst.fd);
      fs.closeSync(src);
      fs.closeSync(dst);
      promptAction.showToast({ message: `Saved ${name}` });
    }).catch((e: BusinessError) => {
      promptAction.showToast({ message: `Could not save: ${e.message}` });
    });
    return 'Choose where to save your file';
  }
}

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController();
  private bridge: HarmonyBridge = new HarmonyBridge(getContext(this) as common.UIAbilityContext);

  build() {
    Column() {
      Web({ src: $rawfile('www/index.html'), controller: this.controller })
        .width('100%')
        .height('100%')
        .backgroundColor('#0D0F1C')
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .databaseAccess(true)
        .fileAccess(true)
        .mediaPlayGestureAccess(false)
        .javaScriptProxy({
          object: this.bridge,
          name: 'codexusHarmony',
          methodList: ['saveFile'],
          controller: this.controller
        })
        .onShowFileSelector((event) => {
          // Import videos, photos and music through the system file picker
          const options = new picker.DocumentSelectOptions();
          options.maxSelectNumber = 30;
          new picker.DocumentViewPicker(getContext(this)).select(options).then((uris: Array<string>) => {
            event?.result.handleFileList(uris);
          }).catch(() => {
            event?.result.handleFileList([]);
          });
          return true;
        })
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#0D0F1C')
  }
}
