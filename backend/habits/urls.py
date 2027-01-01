from django.urls import path

from habits import views, year_recap

urlpatterns = [
    path("", views.index, name="index"),
    path("<int:year>/", views.index, name="index_year"),
    path("api/year/<int:year>/", views.year, name="year"),
    path("api/year/<int:year>/recap/", year_recap.year_recap, name="year_recap"),
    path("api/year/<int:year>/recap/seen/", views.year_recap_seen, name="year_recap_seen"),
    path("api/habit/", views.create, name="create"),
    path("api/layout/", views.layout, name="layout"),
    path("api/habit/<int:habit_id>/", views.update, name="update"),
    path("api/habit/<int:habit_id>/delete/", views.delete, name="delete"),
    path("api/habit/<int:habit_id>/log/", views.log, name="log"),
    path("api/recap/seen/", views.recap_seen, name="recap_seen"),
]
