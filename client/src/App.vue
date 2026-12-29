<script setup>
import { ref } from 'vue';
import { useWebSocket } from './useWebSocket.js';

const { connected, closeCode, author, messages, error, connect, send } = useWebSocket();
const name = ref('');
const text = ref('');

function join() {
  send('hello', { author: name.value });
}

function sendMessage() {
  send('message.send', { text: text.value });
  text.value = '';
}
</script>

<template>
  <h1>Salon</h1>
  <p>
    Connexion : {{ connected ? 'connecté' : 'déconnecté' }}
    <span v-if="closeCode">(code {{ closeCode }})</span>
  </p>
  <button v-if="closeCode" @click="connect">Reconnecter</button>
  <p v-if="error">{{ error }}</p>

  <form v-if="!author" @submit.prevent="join">
    <input v-model="name" placeholder="Votre nom" />
    <button type="submit" :disabled="!connected">Entrer</button>
  </form>

  <template v-else>
    <ul>
      <li v-for="m in messages" :key="m.id">{{ m.author }} : {{ m.text }}</li>
    </ul>
    <form @submit.prevent="sendMessage">
      <input v-model="text" placeholder="Votre message" />
      <button type="submit" :disabled="!connected">Envoyer</button>
    </form>
  </template>
</template>