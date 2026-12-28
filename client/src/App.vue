<script setup>
import { ref, onMounted, onUnmounted } from 'vue';

const messages = ref([]);
const connected = ref(false);
let source;
let lastId = 0;
let retryTimer;

const author = ref('');
const text = ref('');

async function send() {
  const response = await fetch('/api/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ author: author.value, text: text.value }),
  });
  if (response.ok) {
    text.value = '';
  }
}

function connect() {
  source = new EventSource('/api/stream?lastEventId=' + lastId);

  source.onopen = () => { connected.value = true; };
  source.onerror = () => {
    connected.value = false;
    // le navigateur a abandonné : on relance nous-mêmes
    if (source.readyState === EventSource.CLOSED) {
      retryTimer = setTimeout(connect, 3000);
    }
  };

  source.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    lastId = message.id;
    messages.value.push(message);
  });
}

onMounted(connect);

onUnmounted(() => {
  clearTimeout(retryTimer);
  source.close();
});
</script>

<template>
  <h1>Salon</h1>
  <p>Connexion : {{ connected ? 'connecté' : 'déconnecté' }}</p>
  <ul>
    <li v-for="m in messages" :key="m.id">{{ m.author }} : {{ m.text }}</li>
  </ul>
  <form @submit.prevent="send">
  <input v-model="author" placeholder="Auteur" />
  <input v-model="text" placeholder="Votre message" />
  <button type="submit">Envoyer</button>
</form>
</template>