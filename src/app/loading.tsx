'use client';

import { Spin } from 'antd';

export default function Loading() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <Spin size="large" description="Loading..." />
    </div>
  );
}
