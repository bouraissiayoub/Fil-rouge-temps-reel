# Ce qui repose sur la mémoire d'un seul processus

| Élément | Avec deux instances | Au redémarrage | À partager ? |
|---|---|---|---|
| Connexions | chacune sur une instance ; le long polling exige des sessions collantes | coupées, puis reconnexion | non |
| Salons et diffusion | un message n'atteint que les clients de la même instance | recréés au retour | oui (adaptateur Redis) |
| Présence | listes partielles et différentes | recalculée | oui |
| Historiques | différents d'une instance à l'autre | perdus | oui, et persistant |
| Notes | versions divergentes, conflits non détectés | perdues | oui, et persistant |
| Numéros de message et `epoch` | numéros en double ; la reprise recharge tout | repartent de 1 | oui |
| `clientId` récents | un renvoi vers l'autre instance publie deux fois | perdus | oui |
| Seaux de débit | limite doublée | remis à zéro | de préférence |
| Connexions par utilisateur | limite doublée | remis à zéro | de préférence |
