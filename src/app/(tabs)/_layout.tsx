import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';

const ACTIVE: string = '#171717';
const INACTIVE: string = '#9A968F';
const ACCENT: string = '#e07b79';

type IconName = ComponentProps<typeof Ionicons>['name'];

function TabIcon({ on, off, focused, accent }: { on: IconName; off: IconName; focused: boolean; accent?: boolean }) {
  const activeColor: string = accent ? ACCENT : ACTIVE;
  const color: string = focused ? activeColor : INACTIVE;
  return <Ionicons name={focused ? on : off} size={26} color={color} />;
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarActiveTintColor: ACTIVE,
        tabBarInactiveTintColor: INACTIVE,
        tabBarStyle: { backgroundColor: '#FAF9F6', borderTopColor: '#E6E3DD', borderTopWidth: 0.5 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ focused }) => <TabIcon on="home" off="home-outline" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="wardrobe"
        options={{
          title: 'Wardrobe',
          tabBarIcon: ({ focused }) => <TabIcon on="shirt" off="shirt-outline" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="style"
        options={{
          title: 'Style Me',
          tabBarIcon: ({ focused }) => <TabIcon on="sparkles" off="sparkles-outline" focused={focused} accent />,
        }}
      />
      <Tabs.Screen
        name="saved"
        options={{
          title: 'Saved',
          tabBarIcon: ({ focused }) => <TabIcon on="bookmark" off="bookmark-outline" focused={focused} />,
        }}
      />
    </Tabs>
  );
}