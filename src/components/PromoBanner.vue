
<template>
  <Teleport to="body">
    <Transition name="promo">
      <div v-if="visible" class="promo-layer" @click.self="visible = false">
        <aside class="promo" aria-labelledby="promo-title" @keydown.esc="visible = false">

          <!-- Background decoration -->
          <div class="promo-background"></div>
          <div class="promo-glow promo-glow-1"></div>
          <div class="promo-glow promo-glow-2"></div>
          <div class="promo-noise"></div>

          <!-- Floating particles -->
          <div class="promo-particles" aria-hidden="true">
            <span v-for="n in 12" :key="n" :style="{ '--i': n }"></span>
          </div>

          <!-- Decorative vinyl -->
          <div class="promo-disc" aria-hidden="true">
            <div class="disc-grooves"></div>
            <div class="disc-center">
              <i class="mdi mdi-music"></i>
            </div>
          </div>

          <!-- Close -->
          <button
            type="button"
            class="promo-close"
            aria-label="Fechar oferta"
            @click="visible = false"
          >
            <i class="mdi mdi-close" aria-hidden="true"></i>
          </button>

          <!-- Main content -->
          <div class="promo-body">

            <div class="promo-brand">
              <span class="brand-icon">
                <i class="mdi mdi-music-note-eighth"></i>
              </span>
              <span>REPERTÓRIO <strong>ATUALIZADO</strong></span>
            </div>

            <div class="promo-badge">
              <span class="badge-dot"></span>
              <i class="mdi mdi-crown"></i>
              OFERTA ESPECIAL
              <i class="mdi mdi-crown"></i>
            </div>

            <div class="promo-heading">
              <span class="promo-overline">
                <i class="mdi mdi-infinity"></i>
               Tenha Repertórios
              </span>

              <h2 id="promo-title">
               +APP PARA SEMPRE
                <span>SEM PRECISAR PAGAR NUNCA MAIS.</span>
              </h2>

              <p class="promo-description">
                Tenha o repertório para sempre e esqueça as mensalidades.
                Um único pagamento para continuar aproveitando.
              </p>
            </div>

            <div class="promo-divider">
              <span></span>
              <i class="mdi mdi-star-four-points"></i>
              <span></span>
            </div>

            <div class="promo-offer">

              <div class="promo-price">
                <div class="price-caption">
                  <i class="mdi mdi-tag-heart"></i>
                  PAGAMENTO ÚNICO
                </div>

                <div class="price-value">
                  <small>R$</small>
                  <strong>37</strong>
                  <span>,00</span>
                </div>

                <div class="price-benefit">
                  <i class="mdi mdi-check-circle"></i>
                  Acesso para sempre
                </div>
              </div>

              <a
                class="promo-cta"
                :href="link"
                target="_blank"
                rel="noopener noreferrer"
                @click="visible = false"
              >
                <span class="cta-whatsapp">
                  <i class="mdi mdi-whatsapp"></i>
                </span>

                <span class="cta-label">
                  <strong>QUERO O ACESSO VITALÍCIO!</strong>
                  <small>Comprar pelo WhatsApp</small>
                </span>

                <span class="cta-arrow">
                  <i class="mdi mdi-arrow-right"></i>
                </span>
              </a>

            </div>

            <div class="promo-footer">
              <span>
                <i class="mdi mdi-shield-check"></i>
                Compra segura
              </span>
              <span>
                <i class="mdi mdi-infinity"></i>
                Sem mensalidade
              </span>
              <span>
                <i class="mdi mdi-heart"></i>
                Feito para músicos
              </span>
            </div>

          </div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, onMounted } from 'vue'

const SEEN_KEY = 'promo-vitalicio-visto'

const link = `https://wa.me/5586995117998?text=${encodeURIComponent(
  'Olá! Quero o repertório para sempre, pagamento único de R$ 37,00.'
)}`

const visible = ref(false)

onMounted(() => {
  try {
    if (sessionStorage.getItem(SEEN_KEY)) return
    sessionStorage.setItem(SEEN_KEY, '1')
  } catch {}

  visible.value = true
})
</script>

<style scoped>
/* =========================================
   PROMO LAYER
========================================= */

.promo-layer {
  position: fixed;
  inset: 0;
  z-index: 10500;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  background: rgba(0, 0, 0, .76);
  backdrop-filter: blur(9px);
  -webkit-backdrop-filter: blur(9px);
  overflow-y: auto;
}

/* =========================================
   MAIN MODAL
========================================= */

.promo {
  --gold: #f5d47d;
  --gold-light: #fff0b9;
  --emerald: #28d985;

  position: relative;
  isolation: isolate;
  width: 100%;
  min-height: 320px;
  max-height: 95dvh;
  overflow: hidden;

  display: flex;
  justify-content: center;
  align-items: center;

  padding: 30px 24px 25px;

  color: #f6fff9;
  font-family: 'DM Sans', sans-serif;

  background:
    radial-gradient(ellipse at 50% -70%, #246b46 0%, transparent 75%),
    linear-gradient(135deg, #0b2619 0%, #071a11 55%, #0c291b 100%);

  border-bottom: 1px solid #c9a950;
  border-radius: 0 0 26px 26px;

  box-shadow:
    0 30px 90px #000b,
    inset 0 -1px 0 #ffffff12;
}

.promo-background {
  position: absolute;
  inset: 0;
  z-index: -4;
  opacity: .12;
  background-image:
    linear-gradient(#ffffff12 1px, transparent 1px),
    linear-gradient(90deg, #ffffff12 1px, transparent 1px);
  background-size: 36px 36px;
  mask-image: linear-gradient(to bottom, black, transparent);
}

.promo-noise {
  position: absolute;
  inset: 0;
  z-index: -2;
  pointer-events: none;
  opacity: .13;
  background: radial-gradient(#ffffff20 .6px, transparent .8px);
  background-size: 5px 5px;
}

.promo-glow {
  position: absolute;
  z-index: -3;
  width: 300px;
  height: 300px;
  border-radius: 50%;
  filter: blur(95px);
  pointer-events: none;
}

.promo-glow-1 {
  background: #17b86b;
  opacity: .2;
  top: -240px;
  left: 15%;
  animation: promoGlow 8s ease-in-out infinite alternate;
}

.promo-glow-2 {
  background: #e0b94e;
  opacity: .13;
  bottom: -270px;
  right: 10%;
  animation: promoGlow 10s ease-in-out infinite alternate-reverse;
}

/* =========================================
   BRAND
========================================= */

.promo-body {
  position: relative;
  z-index: 2;
  width: min(100%, 850px);
  text-align: center;
}

.promo-brand {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  margin-bottom: 19px;

  color: #d2e8da;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 2.5px;
}

.promo-brand strong {
  color: var(--gold);
}

.brand-icon {
  width: 27px;
  height: 27px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  color: #132719;
  background: linear-gradient(135deg, #fff0b9, #c9a34b);
  font-size: 17px;
  box-shadow: 0 0 18px #f5d47d30;
}

/* =========================================
   BADGE
========================================= */

.promo-badge {
  width: fit-content;
  margin: 0 auto 17px;
  padding: 8px 16px;

  display: flex;
  align-items: center;
  gap: 9px;

  border: 1px solid #e3c36c65;
  border-radius: 50px;
  color: #f8dfa0;
  background: #e5bd5712;

  font-size: 10px;
  font-weight: 900;
  letter-spacing: 1.8px;
}

.promo-badge i {
  font-size: 15px;
  color: var(--gold);
}

.badge-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #35e68e;
  box-shadow: 0 0 12px #35e68e;
  animation: badgePulse 1.5s infinite;
}

/* =========================================
   HEADING
========================================= */

.promo-overline {
  display: block;
  margin-bottom: 8px;
  color: #a7d8b9;
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 3px;
}

.promo-overline i {
  color: var(--gold);
  font-size: 15px;
  vertical-align: middle;
}

#promo-title {
  margin: 0;
  font-family: 'Bebas Neue', sans-serif;
  font-size: clamp(48px, 7vw, 76px);
  font-weight: 400;
  line-height: .92;
  letter-spacing: 1px;
  text-shadow: 0 5px 30px #0008;
}

#promo-title span {
  display: block;
  color: var(--gold);
  background: linear-gradient(
    100deg,
    #ffeeb6,
    #d6ad4d,
    #fff4c9,
    #d6ad4d
  );
  background-size: 250% auto;
  background-clip: text;
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  animation: goldShine 5s linear infinite;
}

.promo-description {
  max-width: 520px;
  margin: 13px auto 18px;
  color: #c3d8c9;
  font-size: 13px;
  line-height: 1.7;
}

/* =========================================
   DIVIDER
========================================= */

.promo-divider {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 13px;
  max-width: 380px;
  margin: 0 auto 17px;
  color: var(--gold);
}

.promo-divider span {
  height: 1px;
  flex: 1;
  background: linear-gradient(90deg, transparent, #c7a34b75);
}

.promo-divider span:last-child {
  background: linear-gradient(90deg, #c7a34b75, transparent);
}

.promo-divider i {
  font-size: 15px;
}

/* =========================================
   OFFER
========================================= */

.promo-offer {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 35px;
}

.promo-price {
  text-align: left;
}

.price-caption {
  color: #f0dca8;
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 1.5px;
}

.price-caption i {
  font-size: 16px;
  vertical-align: middle;
  color: var(--gold);
}

.price-value {
  display: flex;
  align-items: baseline;
  color: var(--gold);
  font-family: 'Bebas Neue', sans-serif;
  line-height: .95;
  text-shadow: 0 5px 25px #f5d47d30;
}

.price-value small {
  font-size: 23px;
  margin-right: 5px;
}

.price-value strong {
  font-size: 78px;
  font-weight: 400;
}

.price-value > span {
  font-size: 34px;
}

.price-benefit {
  margin-top: 5px;
  color: #b8d9c4;
  font-size: 10px;
}

.price-benefit i {
  color: #36dc8a;
  font-size: 14px;
  vertical-align: middle;
}

/* =========================================
   WHATSAPP CTA
========================================= */

.promo-cta {
  position: relative;
  display: flex;
  align-items: center;
  gap: 13px;

  min-height: 69px;
  padding: 11px 18px;

  color: #092817;
  background: linear-gradient(110deg, #45efa0, #20c96f);
  border: 1px solid #9affc7;
  border-radius: 15px;

  text-decoration: none;
  box-shadow:
    0 10px 30px #20d97835,
    inset 0 1px 0 #ffffff80;

  transition: transform .25s, box-shadow .25s, filter .25s;
  animation: buttonGlow 3s ease-in-out infinite;
}

.promo-cta:hover {
  transform: translateY(-4px) scale(1.025);
  filter: brightness(1.08);
  box-shadow: 0 16px 40px #20d97860;
  animation: none;
}

.cta-whatsapp {
  width: 43px;
  height: 43px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: #ffffff40;
}

.cta-whatsapp i {
  font-size: 27px;
}

.cta-label {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}

.cta-label strong {
  font-size: 12px;
  font-weight: 900;
  letter-spacing: .4px;
}

.cta-label small {
  font-size: 10px;
  opacity: .8;
}

.cta-arrow {
  font-size: 22px;
  transition: transform .25s;
}

.promo-cta:hover .cta-arrow {
  transform: translateX(5px);
}

/* =========================================
   FOOTER
========================================= */

.promo-footer {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px 26px;
  margin-top: 21px;
  color: #a9c9b4;
  font-size: 10px;
  font-weight: 600;
}

.promo-footer span {
  display: flex;
  align-items: center;
  gap: 6px;
}

.promo-footer i {
  color: var(--gold);
  font-size: 15px;
}

/* =========================================
   VINYL DECORATION
========================================= */

.promo-disc {
  position: absolute;
  z-index: -1;
  width: 330px;
  height: 330px;
  right: -115px;
  bottom: -175px;

  display: grid;
  place-items: center;
  border-radius: 50%;

  background:
    repeating-radial-gradient(
      circle,
      #171e19 0px,
      #171e19 2px,
      #050a07 3px,
      #252b26 4px,
      #050a07 6px
    );

  border: 5px solid #ffffff0c;
  box-shadow: 0 0 55px #000b;
  opacity: .52;
  pointer-events: none;
  animation: discSpin 14s linear infinite;
}

.disc-grooves {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: conic-gradient(
    transparent,
    #ffffff1c,
    transparent 70deg,
    transparent
  );
}

.disc-center {
  position: relative;
  width: 85px;
  height: 85px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: #192517;
  font-size: 31px;
  background: linear-gradient(135deg, #fff0b5, #bd933d);
  border: 5px solid #151b14;
  box-shadow: 0 0 30px #f5d47d40;
}

/* =========================================
   PARTICLES
========================================= */

.promo-particles span {
  position: absolute;
  left: calc(var(--i) * 8% + 2%);
  bottom: -10px;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--gold);
  box-shadow: 0 0 12px var(--gold);
  opacity: 0;
  pointer-events: none;
  animation: particleFloat calc(4s + var(--i) * .4s) linear infinite;
  animation-delay: calc(var(--i) * -.7s);
}

/* =========================================
   CLOSE
========================================= */

.promo-close {
  position: absolute;
  top: 13px;
  right: 15px;
  z-index: 5;

  width: 39px;
  height: 39px;
  display: grid;
  place-items: center;

  border: 1px solid #ffffff30;
  border-radius: 50%;
  color: #fff;
  background: #ffffff12;
  cursor: pointer;

  transition: .25s;
}

.promo-close:hover {
  background: #ffffff28;
  transform: rotate(90deg);
}

.promo-close i {
  font-size: 20px;
}

/* =========================================
   ANIMATIONS
========================================= */

@keyframes discSpin {
  to { transform: rotate(360deg); }
}

@keyframes goldShine {
  to { background-position: 250% center; }
}

@keyframes badgePulse {
  50% { opacity: .35; transform: scale(.7); }
}

@keyframes buttonGlow {
  50% { box-shadow: 0 10px 40px #20d97860, inset 0 1px 0 #ffffff80; }
}

@keyframes promoGlow {
  to { transform: translate(45px, 35px) scale(1.2); }
}

@keyframes particleFloat {
  0% { transform: translateY(0) scale(0); opacity: 0; }
  15% { opacity: .8; }
  85% { opacity: .5; }
  100% { transform: translateY(-350px) scale(1.5); opacity: 0; }
}

/* =========================================
   TRANSITIONS
========================================= */

.promo-enter-active,
.promo-leave-active {
  transition: opacity .35s ease;
}

.promo-enter-active .promo,
.promo-leave-active .promo {
  transition: transform .5s cubic-bezier(.2,.8,.2,1);
}

.promo-enter-from,
.promo-leave-to {
  opacity: 0;
}

.promo-enter-from .promo,
.promo-leave-to .promo {
  transform: translateY(-100%);
}

/* =========================================
   TABLET
========================================= */

@media (max-width: 700px) {
  .promo {
    padding: 29px 18px 22px;
  }

  .promo-disc {
    right: -175px;
    bottom: -185px;
    opacity: .25;
  }

  #promo-title {
    font-size: clamp(46px, 9vw, 64px);
  }
}

/* =========================================
   MOBILE
========================================= */

@media (max-width: 520px) {
  .promo {
    min-height: auto;
    padding: 27px 16px 19px;
    border-radius: 0 0 21px 21px;
  }

  .promo-brand {
    font-size: 9px;
    letter-spacing: 2px;
    margin-bottom: 15px;
  }

  .promo-badge {
    margin-bottom: 14px;
    padding: 7px 12px;
    font-size: 9px;
  }

  .promo-overline {
    font-size: 9px;
    letter-spacing: 2px;
  }

  #promo-title {
    font-size: clamp(43px, 11vw, 58px);
  }

  .promo-description {
    max-width: 340px;
    font-size: 11px;
    margin: 11px auto 15px;
  }

  .promo-divider {
    max-width: 240px;
    margin-bottom: 14px;
  }

  .promo-offer {
    flex-direction: column;
    gap: 15px;
  }

  .promo-price {
    text-align: center;
  }

  .price-value {
    justify-content: center;
  }

  .price-value strong {
    font-size: 66px;
  }

  .promo-cta {
    width: 100%;
    max-width: 350px;
    justify-content: center;
    min-height: 64px;
  }

  .promo-footer {
    gap: 9px 15px;
    margin-top: 16px;
    font-size: 9px;
  }

  .promo-disc {
    width: 230px;
    height: 230px;
    right: -145px;
    bottom: -145px;
    opacity: .19;
  }

  .promo-close {
    top: 9px;
    right: 9px;
    width: 34px;
    height: 34px;
  }
}

/* =========================================
   SMALL PHONES
========================================= */

@media (max-width: 360px) {
  .promo {
    padding-inline: 12px;
  }

  #promo-title {
    font-size: 42px;
  }

  .promo-footer {
    gap: 8px 10px;
    font-size: 8px;
  }
}

/* =========================================
   ACCESSIBILITY
========================================= */

.promo a:focus-visible,
.promo button:focus-visible {
  outline: 3px solid #fff;
  outline-offset: 4px;
}

@media (prefers-reduced-motion: reduce) {
  .promo *,
  .promo *::before,
  .promo *::after {
    animation: none !important;
    transition: none !important;
  }
}
</style>
