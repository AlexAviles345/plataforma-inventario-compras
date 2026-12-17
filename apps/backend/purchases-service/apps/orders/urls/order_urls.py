from rest_framework.routers import SimpleRouter

from apps.orders.views import ProductCatalogViewSet, PurchaseOrderViewSet
from apps.orders.views.requester_views import RequesterViewSet
from apps.orders.views.supplier_views import SupplierViewSet

router = SimpleRouter(trailing_slash=False)
router.register("orders", PurchaseOrderViewSet, basename="purchase-orders")
router.register("products", ProductCatalogViewSet, basename="purchase-products")
router.register("suppliers", SupplierViewSet, basename="purchase-suppliers")
router.register("requesters", RequesterViewSet, basename="purchase-requesters")

urlpatterns = router.urls
