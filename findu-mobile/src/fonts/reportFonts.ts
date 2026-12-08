import * as Font from 'expo-font';

export const reportFontAssets = {
  MaterialSymbolsOutlined_400_FILL0: require('../../assets/fonts/MaterialSymbolsOutlined_400_FILL0.ttf'),
  MaterialSymbolsOutlined_400_FILL1: require('../../assets/fonts/MaterialSymbolsOutlined_400_FILL1.ttf'),
};

export async function loadReportFonts(): Promise<void> {
  await Font.loadAsync(reportFontAssets);
}
