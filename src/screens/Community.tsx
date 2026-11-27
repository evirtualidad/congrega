import React from 'react';
import { Segmented } from '../ui/Controls';
import { Reveal } from '../ui/Motion';
import { PrayerScreen } from './PrayerScreen';
import { GroupScreen, GroupsScreen } from './Groups';

export type CommunityTab = 'prayers' | 'groups';

/** Comunidad: la oración y los grupos, con un interruptor arriba. */
export function CommunityScreen({ tab, setTab, groupId, setGroupId }: { tab: CommunityTab; setTab: (t: CommunityTab) => void; groupId: string | null; setGroupId: (id: string | null) => void }) {
  if (tab === 'groups' && groupId) return <GroupScreen id={groupId} onBack={() => setGroupId(null)} />;
  const switcher = (
    <Reveal index={0}>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { key: 'prayers', label: 'Oración' },
          { key: 'groups', label: 'Grupos' },
        ]}
      />
    </Reveal>
  );
  return tab === 'prayers' ? <PrayerScreen switcher={switcher} /> : <GroupsScreen onOpen={setGroupId} switcher={switcher} />;
}
