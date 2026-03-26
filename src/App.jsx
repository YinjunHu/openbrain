import { ChatProvider, useChat } from './context/ChatContext';
import Sidebar from './components/Sidebar';
import ChatWindow from './components/ChatWindow';
import LogPanel from './components/LogPanel';
import MediaGallery from './components/MediaGallery';

function AppContent() {
  const state = useChat();
  return (
    <div style={{
      display: 'flex',
      height: '100vh',
      width: '100vw',
      overflow: 'hidden',
    }}>
      <Sidebar />
      {state.activeView === 'media' ? <MediaGallery /> : <ChatWindow />}
    </div>
  );
}

function App() {
  return (
    <ChatProvider>
      <AppContent />
      <LogPanel />
    </ChatProvider>
  );
}

export default App;
