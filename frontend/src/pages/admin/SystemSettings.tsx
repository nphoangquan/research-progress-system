import { useState } from 'react';
import { PageHeader } from '../../components/ui/Page';
import Segmented from '../../components/ui/Segmented';
import GeneralSettings from './settings/GeneralSettings';
import EmailSettings from './settings/EmailSettings';
import StorageSettings from './settings/StorageSettings';
import SecuritySettings from './settings/SecuritySettings';
import MaintenanceSettings from './settings/MaintenanceSettings';
import SystemHealth from './settings/SystemHealth';

const sections = {
  general: { label: 'Chung', Section: GeneralSettings },
  email: { label: 'Email', Section: EmailSettings },
  storage: { label: 'Lưu trữ', Section: StorageSettings },
  security: { label: 'Bảo mật', Section: SecuritySettings },
  maintenance: { label: 'Bảo trì', Section: MaintenanceSettings },
  health: { label: 'Trạng thái', Section: SystemHealth },
};
type SectionId = keyof typeof sections;

export default function SystemSettings() {
  const [active, setActive] = useState<SectionId>('general');
  const { Section } = sections[active];

  return (
    <>
      <PageHeader title="Cài đặt hệ thống" subtitle="Áp dụng cho mọi người dùng." />
      <div className="mb-8">
        <Segmented
          label="Nhóm cài đặt"
          options={Object.entries(sections).map(([id, { label }]) => ({
            value: id as SectionId,
            label,
          }))}
          value={active}
          onChange={setActive}
        />
      </div>
      <Section />
    </>
  );
}
