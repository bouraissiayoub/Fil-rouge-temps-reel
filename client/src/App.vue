<script setup>
import { computed, ref } from 'vue';
import { ROOMS, useSocket } from './useSocket.js';

const {
  author, connected, current, joined, rooms, error, announcements,
  connect, show, leave, sendMessage, typing,
} = useSocket();

const name = ref('');
const text = ref('');
const sending = ref(false);
const room = computed(() => rooms[current.value]);

async function submit() {
  if (sending.value) return;
  sending.value = true;
  const sent = text.value;
  // le texte n'est effacé que si le serveur l'a accepté
  if (await sendMessage(current.value, sent) && text.value === sent) text.value = '';
  sending.value = false;
}
</script>

<template>
  <h1>Salon</h1>
  <p>Connexion : {{ connected ? 'connecté' : 'déconnecté' }}</p>
  <p v-if="error" role="alert">{{ error }}</p>

  <form v-if="!author" @submit.prevent="connect(name)">
    <label>Votre nom <input v-model="name" /></label>
    <button type="submit">Entrer</button>
  </form>

  <template v-else>
    <nav aria-label="Salons">
      <button
        v-for="r in ROOMS"
        :key="r"
        :aria-current="r === current ? 'true' : undefined"
        @click="show(r)"
      >
        {{ r }}<span v-if="joined.includes(r)"> ✓</span>
      </button>
    </nav>

    <section v-if="room">
      <h2>{{ current }}</h2>
      <button @click="leave(current)">Quitter ce salon</button>
      <p>Présents : {{ room.users.join(', ') }}</p>
      <ul>
        <li v-for="m in room.messages" :key="m.id">{{ m.author }} : {{ m.text }}</li>
      </ul>
      <p class="typing">
        <span v-if="room.typing.length">{{ room.typing.join(', ') }} en train d’écrire…</span>
      </p>
      <form @submit.prevent="submit">
        <label>
          Votre message
          <input v-model="text" @input="typing(current, text !== '')" />
        </label>
        <button type="submit" :disabled="sending">Envoyer</button>
      </form>
    </section>
    <p v-else>Choisissez un salon.</p>
  </template>

  <!-- présente dès le chargement, sinon les annonces ne sont pas lues -->
  <div class="sr-only" role="log" aria-label="Annonces">
    <p v-for="a in announcements" :key="a.id">{{ a.text }}</p>
  </div>
</template>

<style scoped>
[aria-current] {
  font-weight: bold;
  text-decoration: underline;
}

.typing {
  min-height: 1.5em;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
