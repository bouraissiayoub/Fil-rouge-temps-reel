<script setup>
import { ref, onMounted, onUnmounted } from 'vue';

const messages = ref([]);
const connected = ref(false);
let source;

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

onMounted(() => {
  source = new EventSource('/api/stream');

  source.onopen = () => { connected.value = true; };
  source.onerror = () => { connected.value = false; };

  source.addEventListener('message', (event) => {
    messages.value.push(JSON.parse(event.data));
  });
});

onUnmounted(() => {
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