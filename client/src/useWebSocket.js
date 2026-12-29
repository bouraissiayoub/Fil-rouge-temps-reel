import { ref, onMounted, onUnmounted } from 'vue';

export function useWebSocket() {
  const connected = ref(false);
  const closeCode = ref(null);
  const author = ref('');
  const messages = ref([]);
  const error = ref('');
  let socket;

  function connect() {
    socket = new WebSocket(`ws://${location.host}/ws`);

    socket.addEventListener('open', () => {
      connected.value = true;
      closeCode.value = null;
      messages.value = [];
    });

    socket.addEventListener('close', (event) => {
      connected.value = false;
      closeCode.value = event.code;
      author.value = ''; // nouvelle connexion = nouveau hello
    });

    socket.addEventListener('message', (event) => {
      const { type, payload } = JSON.parse(event.data);
      if (type === 'welcome') author.value = payload.author;
      if (type === 'message.new') messages.value.push(payload);
      if (type === 'error') error.value = payload.message;
    });
  }

  function send(type, payload) {
    if (!connected.value) return;
    error.value = '';
    socket.send(JSON.stringify({ type, v: 1, payload }));
  }

  onMounted(connect);
  onUnmounted(() => socket.close(1000));

  return { connected, closeCode, author, messages, error, connect, send };
}