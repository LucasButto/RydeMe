import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastProvider } from './components/Toast';
import { UserDataProvider } from './data/UserDataContext';
import { MainScreen } from './screens/MainScreen';
import { GeoProvider } from './state/GeoContext';
import { RouteProvider } from './state/RouteContext';
import { UiProvider } from './state/UiContext';

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <UserDataProvider>
          <GeoProvider>
            <RouteProvider>
              <UiProvider>
                <Routes>
                  <Route path="/" element={<MainScreen />} />
                  <Route path="/r" element={<MainScreen />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </UiProvider>
            </RouteProvider>
          </GeoProvider>
        </UserDataProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
