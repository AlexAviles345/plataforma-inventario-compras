from rest_framework.routers import SimpleRouter

from orders.views import ProductCatalogViewSet, PurchaseOrderViewSet
from orders.views.supplier_views import SupplierViewSet

router = SimpleRouter(trailing_slash=False)
router.register("orders", PurchaseOrderViewSet, basename="purchase-orders")
router.register("products", ProductCatalogViewSet, basename="purchase-products")
router.register("suppliers", SupplierViewSet, basename="purchase-suppliers")

urlpatterns = router.urls
