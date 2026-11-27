import React from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { Icon } from '../ui/Icon';
import { Press } from '../ui/Motion';
import { Txt } from '../ui/Txt';
import { useInsets } from '../ui/Chrome';
import { useTheme } from '../theme';
import { LEGAL, type LegalKind } from '../lib/legal';

/** Política de privacidad y términos, leíbles dentro de la app (Apple y Google piden que estén al alcance). */
export function LegalModal({ kind, onClose }: { kind: LegalKind | null; onClose: () => void }) {
  const { c } = useTheme();
  const { top, bottom } = useInsets();
  const doc = kind ? LEGAL[kind] : null;
  return (
    <Modal visible={!!kind} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: top + 8, paddingHorizontal: 20, paddingBottom: 10, gap: 12 }}>
          <Txt v="h3" style={{ flex: 1 }}>
            {doc?.title}
          </Txt>
          <Press onPress={onClose} accessibilityRole="button" accessibilityLabel="Cerrar" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="x" size={20} color={c.ink} />
          </Press>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: bottom + 40, gap: 6 }} showsVerticalScrollIndicator={false}>
          {doc?.sections.map((s) => (
            <View key={s.h} style={{ gap: 8, marginTop: 14 }}>
              <Txt v="h3">{s.h}</Txt>
              {s.p.map((x, i) => (
                <Txt key={i} color="inkSoft">
                  {x}
                </Txt>
              ))}
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}
