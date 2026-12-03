// Customer-facing wording only; retail orderReady remains the purchase gate.
(() => {
  'use strict';
  window.CurtainsUKCurtainStock = (fabric) => {
    if (fabric?.orderReady === true) return 'Fabric in stock';
    switch (fabric?.availability) {
      case 'Sample available; curtains awaiting supplier stock':
        return 'Fabric not in stock for curtains. Samples available.';
      case 'Out of stock — awaiting supplier stock':
        return 'Fabric not in stock';
      case 'Fabric available':
        return 'Fabric in stock. Online pricing unavailable.';
      case 'No longer available':
        return 'Fabric no longer available';
      default:
        return 'Fabric stock to be confirmed';
    }
  };
})();
