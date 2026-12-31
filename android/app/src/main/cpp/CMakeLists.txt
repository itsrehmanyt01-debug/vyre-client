cmake_minimum_required(VERSION 3.22.1)
project(vyre_android_window LANGUAGES CXX)

add_library(vyre_android_window SHARED vyre_android_window.cpp)
target_compile_features(vyre_android_window PRIVATE cxx_std_17)
target_compile_options(vyre_android_window PRIVATE -Wall -Wextra -Werror)
find_library(android-lib android REQUIRED)
find_library(log-lib log REQUIRED)
target_link_libraries(vyre_android_window PRIVATE ${android-lib} ${log-lib})
