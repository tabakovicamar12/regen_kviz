import {
  MirandaSans_400Regular,
  MirandaSans_500Medium,
  MirandaSans_600SemiBold,
  MirandaSans_700Bold,
  useFonts,
} from '@expo-google-fonts/miranda-sans';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { color } from '../ui/theme';

export default function RootLayout() {
  const [loaded] = useFonts({
    MirandaSans_400Regular,
    MirandaSans_500Medium,
    MirandaSans_600SemiBold,
    MirandaSans_700Bold,
  });

  if (!loaded) return <View style={{ flex: 1, backgroundColor: color.ground }} />;

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: color.ground },
          animation: 'fade',
        }}
      />
    </SafeAreaProvider>
  );
}
