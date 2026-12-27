import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.genioplay.meucomercio',
  appName: 'Meu Comércio',
  webDir: 'www',
  server: {hostname:'meucomercio.genioplay.com.br',androidScheme:'https'},
  android:{allowMixedContent:false,adjustMarginsForEdgeToEdge:'force', webContentsDebuggingEnabled:false}
};

export default config;
