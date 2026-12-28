// Ajusta o projeto Android que o Capacitor acabou de criar (rode depois de `npx cap add android`).
// Tela deitada e cheia, tela sempre ligada, ícone, abertura e número da versão.
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, readdirSync, existsSync, rmSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const app = root + 'android/app/';
const res = app + 'src/main/res/';
const { appId } = JSON.parse(readFileSync(root + 'capacitor.config.json'));
if (!existsSync(app)) throw new Error('Pasta android/ não encontrada: rode antes "npx cap add android".');

// troca um trecho e falha alto se o modelo do Capacitor mudar
function edit(file, find, put) {
  const text = readFileSync(file, 'utf8');
  if (text.includes(put)) return;
  if (!(typeof find === 'string' ? text.includes(find) : find.test(text))) throw new Error(`Não achei "${find}" em ${file}`);
  writeFileSync(file, text.replace(find, put));
}

const manifest = app + 'src/main/AndroidManifest.xml';
// jogo: assim o Android respeita a tela deitada também em tablets e dobráveis
edit(manifest, '<application\n', '<application\n        android:appCategory="game"\n');
edit(manifest, 'android:name=".MainActivity"', 'android:name=".MainActivity"\n            android:screenOrientation="sensorLandscape"');

writeFileSync(`${app}src/main/java/${appId.replaceAll('.', '/')}/MainActivity.java`, `package ${appId};

import android.os.Bundle;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemBars();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    // barras do sistema escondidas; um arrastar da borda mostra por alguns segundos
    private void hideSystemBars() {
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }
}
`);

// a Play Store exige um número de versão maior a cada envio
const code = Number(process.env.VERSION_CODE || 1);
edit(app + 'build.gradle', /versionCode \d+/, `versionCode ${code}`);
edit(app + 'build.gradle', /versionName "[^"]*"/, `versionName "1.0.${code}"`);

// AdMob: código do app no manifesto, e anúncios de teste só na versão de depuração (o APK de teste)
const admob = JSON.parse(readFileSync(root + 'admob.json'));
edit(manifest, '</application>', `    <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="${admob.appId}" />\n    </application>`);
mkdirSync(app + 'src/debug/assets/public', { recursive: true });
writeFileSync(app + 'src/debug/assets/public/anuncios.json', '{"teste":true}\n');
// o SDK de anúncios é grande: mais memória para o Gradle não falhar
edit(root + 'android/gradle.properties', /-Xmx\d+[mg]/, '-Xmx3072m');

// ícones
const art = root + 'resources/';
for (const dir of readdirSync(res).filter(d => /^mipmap-.*dpi$/.test(d) && !d.includes('anydpi')))
  for (const name of ['ic_launcher', 'ic_launcher_round', 'ic_launcher_foreground'])
    copyFileSync(`${art}${name}.png`, `${res}${dir}/${name}.png`);
mkdirSync(res + 'drawable-nodpi', { recursive: true });
copyFileSync(art + 'ic_launcher_background.png', res + 'drawable-nodpi/ic_launcher_bg.png');
for (const name of ['ic_launcher.xml', 'ic_launcher_round.xml'])
  edit(`${res}mipmap-anydpi-v26/${name}`, '@color/ic_launcher_background', '@drawable/ic_launcher_bg');
rmSync(res + 'drawable-v24/ic_launcher_foreground.xml', { force: true });

// tela de abertura: fundo escuro liso com o ícone (nada é esticado em nenhuma tela)
for (const dir of readdirSync(res).filter(d => d.startsWith('drawable'))) rmSync(`${res}${dir}/splash.png`, { force: true });
writeFileSync(res + 'drawable/splash.xml', '<?xml version="1.0" encoding="utf-8"?>\n<shape xmlns:android="http://schemas.android.com/apk/res/android"><solid android:color="#101418"/></shape>\n');
edit(res + 'values/styles.xml', '<item name="android:background">@drawable/splash</item>',
  '<item name="android:background">@drawable/splash</item>\n        <item name="windowSplashScreenBackground">#101418</item>\n        <item name="windowSplashScreenAnimatedIcon">@mipmap/ic_launcher_foreground</item>\n        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>');

console.log(`Android pronto (versão 1.0.${code}).`);
