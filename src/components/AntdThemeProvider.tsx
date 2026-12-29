'use client';

import { App as AntdApp, ConfigProvider } from 'antd';

export function AntdThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <ConfigProvider
      theme={{
        token: {
          colorPrimary: '#059669',
          borderRadius: 10,
          borderRadiusLG: 12,
          padding: 16,
          paddingLG: 20,
          colorBgLayout: '#f8fafc',
          controlHeight: 40,
          controlHeightLG: 44,
        },
        components: {
          Card: {
            borderRadiusLG: 12,
          },
          Menu: {
            itemBorderRadius: 8,
          },
        },
      }}
    >
      <AntdApp>{children}</AntdApp>
    </ConfigProvider>
  );
}
