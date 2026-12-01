const premiumBtn = document.getElementById('premium-btn');
const premiumContent = document.getElementById('premium-content');

const buyBtn = document.getElementById('buy-btn');
const premiumBuyBtn = document.getElementById('premium-buy-btn');

const whatsappNumber = "+254727769411";
const messageText = encodeURIComponent("Hello Moses Kamoche, I want to buy the lollipop.");

function openWhatsApp() {
    const url = `https://wa.me/${whatsappNumber.replace(/\D/g, '')}?text=${messageText}`;
    window.open(url, '_blank');
}

buyBtn.onclick = openWhatsApp;
premiumBuyBtn.onclick = openWhatsApp;

premiumBtn.onclick = () => {
    premiumContent.classList.toggle('hidden');
};
